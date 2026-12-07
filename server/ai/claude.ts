// Claude (Anthropic) provider: the same contract as GeminiProvider, chosen per person in Settings.
// One reservation = one generation: the SDK's own retries are off (the harness retries within the job budget).
import Anthropic from '@anthropic-ai/sdk';
import { transformJSONSchema } from '@anthropic-ai/sdk/lib/transform-json-schema';
import { z } from 'zod';
import { assertNonNegativeSafeInt, validateUsage } from './pricing.js';
import { ProviderCallError, type AiProvider, type AiProviderResult, type AiRequest, type AiUsage } from './types.js';

export const CLAUDE_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];

const payloadSchema = z.strictObject({
  system: z.string(),
  stablePrefix: z.string().optional(),
  request: z.string(),
  untrusted: z.record(z.string(), z.unknown()).optional(),
  responseSchema: z.record(z.string(), z.unknown()).optional(),
});

const zeroUsage = (): AiUsage => ({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 });

/** Claude's enforced JSON-schema mode has hard limits (24 optional properties, 16 union-typed properties across the
 *  schema; every object closed). A schema that fits is enforced by the API; one that doesn't (the build schema: 135
 *  optional properties and open-keyed maps) goes in the prompt and is validated by our own zod check like every answer. */
export function fitsStructuredOutput(schema: Record<string, unknown>): boolean {
  let optional = 0, unions = 0, open = false;
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const o = n as Record<string, any>;
    if (o.properties && typeof o.properties === 'object') {
      const req = new Set<string>(Array.isArray(o.required) ? o.required : []);
      for (const [k, v] of Object.entries<any>(o.properties)) {
        if (!req.has(k)) optional++;
        if (v && (v.anyOf || Array.isArray(v.type))) unions++;
      }
    }
    if (o.additionalProperties && o.additionalProperties !== false) open = true; // a map: Claude would only ever return {}
    if (o.oneOf || o.not || o.patternProperties) open = true;
    Object.values(o).forEach(walk);
  };
  walk(schema);
  return !open && optional <= 24 && unions <= 16;
}

/** Our three levels → Claude's effort and thinking. "minimal" turns thinking off (Haiku: disabled; Sonnet 5.5 rejects
 *  disabled, so between_tools, which never thinks without tools). */
function thinkingFor(model: ClaudeModel, level: string) {
  if (level === 'minimal') return { effort: 'low' as const, thinking: model === 'claude-haiku-5-5' ? { type: 'disabled' as const } : { type: 'between_tools' as const } };
  if (level === 'low') return { effort: 'low' as const, thinking: { type: 'adaptive' as const } };
  if (level === 'medium') return { effort: 'medium' as const, thinking: { type: 'adaptive' as const } };
  throw new Error('Invalid thinking level');
}

function mapUsage(u: Anthropic.Usage | undefined): AiUsage {
  try {
    if (!u) throw new Error('Missing usage');
    const uncached = assertNonNegativeSafeInt(u.input_tokens, 'input tokens');
    const written = u.cache_creation_input_tokens == null ? 0 : assertNonNegativeSafeInt(u.cache_creation_input_tokens, 'cache writes');
    const read = u.cache_read_input_tokens == null ? 0 : assertNonNegativeSafeInt(u.cache_read_input_tokens, 'cache reads');
    // Claude reports uncached, written and read input separately; our ledger wants the total with the cached part.
    // (No cache_control is sent, so writes are 0; if any appear they are charged at the full input rate, never less.)
    return validateUsage({ inputTokens: uncached + written + read, cachedInputTokens: read, outputTokens: assertNonNegativeSafeInt(u.output_tokens, 'output tokens') });
  } catch {
    throw new ProviderCallError('invalid_usage', 'Claude returned invalid usage');
  }
}

function mapSdkError(error: unknown, signal: AbortSignal): ProviderCallError {
  if (signal.aborted || error instanceof Anthropic.APIUserAbortError) return new ProviderCallError('aborted', 'Claude call aborted', { cause: error });
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return new ProviderCallError('provider_unavailable', 'Claude authentication failed', { usage: zeroUsage() });
  if (error instanceof Anthropic.PaymentRequiredError) return new ProviderCallError('credits_exhausted', 'Claude credits are used up', { usage: zeroUsage() });
  if (error instanceof Anthropic.BadRequestError) {
    const type = (error.error as any)?.error?.type;
    if (type === 'billing_error') return new ProviderCallError('credits_exhausted', 'Claude credits are used up', { usage: zeroUsage() });
    const message = (error.error as any)?.error?.message;
    return new ProviderCallError('invalid_request', 'Claude rejected the request', { usage: zeroUsage(), diagnostic: typeof message === 'string' ? message.slice(0, 500) : undefined });
  }
  if (error instanceof Anthropic.RateLimitError) return new ProviderCallError('rate_limited', 'Claude rate limit reached', { usage: zeroUsage() });
  // 5xx / 529 overloaded: the API returned an error instead of a message, so nothing was generated or billed.
  if (error instanceof Anthropic.InternalServerError) return new ProviderCallError('provider_unavailable', 'Claude service unavailable', { usage: zeroUsage() });
  // Network failures and timeouts give no evidence of zero spending: the full reservation is charged.
  return new ProviderCallError('provider_error', 'Claude call failed', { cause: error });
}

/** Text answer → JSON: the whole text, or the one JSON object inside a ```json fence / surrounding words. */
function parseJson(text: string): unknown {
  const t = text.trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(t)?.[1];
  if (fenced) return JSON.parse(fenced);
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('No JSON');
}

type ClaudeClient = { messages: Pick<Anthropic['messages'], 'create'> };

export class ClaudeProvider implements AiProvider {
  readonly id = 'anthropic' as const;
  readonly offline = false;
  constructor(private readonly client: ClaudeClient) {}

  static fromKey(apiKey: string) {
    return new ClaudeProvider(new Anthropic({ apiKey, maxRetries: 0, timeout: 90_000 }));
  }

  async generate(request: AiRequest, signal: AbortSignal): Promise<AiProviderResult> {
    let params: Anthropic.MessageCreateParamsNonStreaming;
    try {
      const payload = payloadSchema.parse(request.payload);
      if (!(CLAUDE_MODELS as readonly string[]).includes(request.model)) throw new Error('Unsupported Claude model');
      const model = request.model as ClaudeModel;
      // Haiku 5.5's price doubles above 100K prompt tokens; the ledger prices the lower tier, so never exceed it.
      if (model === 'claude-haiku-5-5' && request.maxInputTokens > 100_000) throw new Error('Haiku prompt over 100K tokens');
      assertNonNegativeSafeInt(request.maxOutputTokens, 'maxOutputTokens');
      if (request.maxOutputTokens === 0) throw new Error('Output bound must be positive');
      const { effort, thinking } = thinkingFor(model, request.thinking);

      const content: Anthropic.TextBlockParam[] = [];
      if (payload.stablePrefix !== undefined) content.push({ type: 'text', text: payload.stablePrefix });
      content.push({ type: 'text', text: JSON.stringify({ source: 'person', request: payload.request }) });
      // Nest user-controlled keys so they cannot overwrite the trust marker (same as Gemini).
      if (payload.untrusted !== undefined) content.push({ type: 'text', text: JSON.stringify({ untrusted: true, data: payload.untrusted }) });

      const schema = payload.responseSchema;
      const enforced = schema !== undefined && fitsStructuredOutput(schema);
      const system = schema !== undefined && !enforced
        ? `${payload.system}\n\nAnswer with ONE JSON object and nothing else (no prose, no code fence). It must match this JSON Schema exactly:\n${JSON.stringify(schema)}`
        : payload.system;
      params = {
        model, max_tokens: request.maxOutputTokens, system,
        messages: [{ role: 'user', content }],
        thinking,
        output_config: { effort, ...(enforced ? { format: { type: 'json_schema', schema: transformJSONSchema(schema as any) as Record<string, unknown> } } : {}) },
      } as Anthropic.MessageCreateParamsNonStreaming;
    } catch {
      throw new ProviderCallError('invalid_request', 'Invalid Claude payload or request', { usage: zeroUsage() });
    }
    if (signal.aborted) throw new ProviderCallError('aborted', 'Claude call aborted');

    let message: Anthropic.Message;
    try { message = await this.client.messages.create(params, { signal }); }
    catch (error) { throw mapSdkError(error, signal); }

    const usage = mapUsage(message.usage);
    if (message.stop_reason === 'refusal') throw new ProviderCallError('malformed_response', 'Claude refused', { usage });
    // Thinking blocks are never application output.
    const text = message.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
    try {
      if (!text) throw new Error('Empty response');
      return { content: parseJson(text), usage };
    } catch {
      throw new ProviderCallError('malformed_response', 'Claude returned invalid JSON', { usage });
    }
  }
}
