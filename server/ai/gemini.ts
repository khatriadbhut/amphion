import {
  ApiError,
  FinishReason,
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type GoogleGenAI,
  type Part,
} from '@google/genai';
import { z } from 'zod';
import { assertNonNegativeSafeInt, safeAddNano, validateUsage } from './pricing.js';
import {
  ProviderCallError,
  type AiProvider,
  type AiProviderResult,
  type AiRequest,
  type AiUsage,
} from './types.js';

export interface GeminiPayload {
  system: string;
  stablePrefix?: string;
  request: string;
  untrusted?: Record<string, unknown>;
  responseSchema?: Record<string, unknown>;
}

const payloadSchema = z.strictObject({
  system: z.string(),
  stablePrefix: z.string().optional(),
  request: z.string(),
  untrusted: z.record(z.string(), z.unknown()).optional(),
  responseSchema: z.record(z.string(), z.unknown()).optional(),
});

const thinkingLevels = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
} as const;

const zeroUsage = (): AiUsage => ({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 });

/** Accept a real SDK client or just its generateContent surface for offline tests. */
type GeminiClient = { models: Pick<GoogleGenAI['models'], 'generateContent'> };

function mapUsage(response: GenerateContentResponse): AiUsage {
  try {
    const metadata = response.usageMetadata;
    if (!metadata) throw new Error('Missing usage metadata');
    // promptTokenCount already INCLUDES cache hits; never add cached tokens to it.
    const inputTokens = assertNonNegativeSafeInt(metadata.promptTokenCount, 'prompt tokens');
    const cachedInputTokens = metadata.cachedContentTokenCount === undefined
      ? 0 : assertNonNegativeSafeInt(metadata.cachedContentTokenCount, 'cached tokens');
    // Zero counters may be omitted (especially for a blocked/empty response).
    const candidates = metadata.candidatesTokenCount === undefined
      ? 0 : assertNonNegativeSafeInt(metadata.candidatesTokenCount, 'candidate tokens');
    const thoughts = metadata.thoughtsTokenCount === undefined
      ? 0 : assertNonNegativeSafeInt(metadata.thoughtsTokenCount, 'thought tokens');
    // SDK totalTokenCount includes prompt tokens too. Sum only these two disjoint counters.
    return validateUsage({
      inputTokens,
      cachedInputTokens,
      outputTokens: safeAddNano(candidates, thoughts, 'output tokens'),
    });
  } catch {
    // Unknown/invalid accounting must charge the wrapper's full reservation.
    throw new ProviderCallError('invalid_usage', 'Gemini returned invalid usage metadata');
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function mapSdkError(error: unknown, signal: AbortSignal): ProviderCallError {
  const record = asRecord(error);
  if (signal.aborted || record.name === 'AbortError' || record.name === 'TimeoutError'
    || record.code === 'ABORT_ERR' || record.code === 'ETIMEDOUT') {
    // The SDK documents that client abort does not cancel server billing.
    return new ProviderCallError('aborted', 'Gemini call aborted', { cause: error });
  }

  // ApiError exposes numeric .status. Its message can contain Google's JSON error
  // envelope; inspect only structured status/reason fields, never classify arbitrary
  // raw message text as a free refusal (a dropped connection may already be billed).
  let envelope: Record<string, unknown> = {};
  if (error instanceof ApiError) {
    try { envelope = asRecord(asRecord(JSON.parse(error.message)).error); } catch { /* Not JSON. */ }
  }
  const status = record.status ?? record.code ?? envelope.code;
  const symbols = [record.status, record.code, envelope.status];
  const details = Array.isArray(envelope.details) ? envelope.details : [];
  const badKey = symbols.includes('API_KEY_INVALID')
    || details.some((detail) => asRecord(detail).reason === 'API_KEY_INVALID');
  const missingKey = error instanceof Error && (
    error.message === 'Trying to set API key header but apiKey is not set'
    || error.message === 'Authentication is not set up. Please provide either a project and location, or an API key, or a custom base URL.'
  );

  // Explicit HTTP refusals are known zero-generation failures. Check credentials
  // first because Google can report an invalid key as HTTP 400 / INVALID_ARGUMENT.
  if (badKey || missingKey || status === 401 || status === 403
    || symbols.includes('UNAUTHENTICATED') || symbols.includes('PERMISSION_DENIED')) {
    return new ProviderCallError('provider_unavailable', 'Gemini authentication failed', { usage: zeroUsage() });
  }
  if (status === 400 || symbols.includes('INVALID_ARGUMENT')) {
    // Keep Google's own reason (e.g. "Thinking level MINIMAL is not supported") in memory for repair
    // and developers; capped, and never persisted. Content is a request-config explanation, not output.
    const diagnostic = typeof envelope.message === 'string' ? envelope.message.slice(0, 500) : undefined;
    return new ProviderCallError('invalid_request', 'Gemini rejected the request', { usage: zeroUsage(), diagnostic });
  }
  // 402 = the project's prepaid credits are used up. Not a rate limit: retrying can never help.
  if (status === 402) {
    return new ProviderCallError('credits_exhausted', 'Gemini prepaid credits are used up', { usage: zeroUsage() });
  }
  if (status === 429 || symbols.includes('RESOURCE_EXHAUSTED')) {
    return new ProviderCallError('rate_limited', 'Gemini rate limit reached', { usage: zeroUsage() });
  }
  if (typeof status === 'number' && status >= 500 && status <= 599) {
    // This non-streaming call normally rejects before any response/usage exists.
    // If an error does carry generation evidence, a zero-cost refusal is unsafe.
    const metadata = asRecord(record.usageMetadata ?? envelope.usageMetadata);
    if (Object.values(metadata).some((value) => typeof value === 'number' && value > 0)
      || record.response !== undefined) {
      return new ProviderCallError('provider_error', 'Gemini failed after generation may have started', { cause: error });
    }
    return new ProviderCallError('provider_unavailable', 'Gemini service unavailable', { usage: zeroUsage() });
  }
  // Network failures and unrecognized errors give no evidence of zero spending.
  return new ProviderCallError('provider_error', 'Gemini call failed', { cause: error });
}

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini' as const;
  readonly offline = false;

  constructor(private readonly client: GeminiClient) {}

  async generate(request: AiRequest, signal: AbortSignal): Promise<AiProviderResult> {
    let parameters: GenerateContentParameters;
    try {
      const payload: GeminiPayload = payloadSchema.parse(request.payload);
      if (request.model !== 'gemini-3.8-flash' && request.model !== 'gemini-3.5-flash-lite') {
        throw new Error('Unsupported Gemini model');
      }
      if (!Object.hasOwn(thinkingLevels, request.thinking)) throw new Error('Invalid thinking level');
      // Measured 2026-12-06: gemini-3.8-flash rejects MINIMAL with a 400; Flash-Lite accepts all three.
      if (request.model === 'gemini-3.8-flash' && request.thinking === 'minimal') throw new Error('3.8 Flash has no minimal thinking');
      assertNonNegativeSafeInt(request.maxOutputTokens, 'maxOutputTokens');
      if (request.maxOutputTokens === 0) throw new Error('Output bound must be positive');

      const parts: Part[] = [];
      // Preserve the prefix verbatim and first for Gemini's implicit caching.
      if (payload.stablePrefix !== undefined) parts.push({ text: payload.stablePrefix });
      parts.push({ text: JSON.stringify({ source: 'person', request: payload.request }) });
      if (payload.untrusted !== undefined) {
        // Nest user-controlled keys so they cannot overwrite the trust marker.
        parts.push({ text: JSON.stringify({ untrusted: true, data: payload.untrusted }) });
      }
      // Fail locally on circular/BigInt schema data as well as untrusted data.
      if (payload.responseSchema !== undefined) JSON.stringify(payload.responseSchema);

      parameters = {
        model: request.model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: payload.system,
          temperature: 0.4,
          candidateCount: 1,
          // Gemini maxOutputTokens bounds the combined generated response,
          // including thinking. Pass the reservation unchanged, with no separate
          // thinkingBudget (Gemini 3.x supports thinkingLevel instead).
          maxOutputTokens: request.maxOutputTokens,
          thinkingConfig: { thinkingLevel: thinkingLevels[request.thinking] },
          responseMimeType: 'application/json',
          ...(payload.responseSchema !== undefined ? { responseJsonSchema: payload.responseSchema } : {}),
          abortSignal: signal,
          // One reservation covers ONE generation: no hidden retry or continuation.
          httpOptions: { retryOptions: { attempts: 1 } },
          automaticContinuation: false,
          // No tools or Google Search are supplied.
        },
      };
    } catch {
      throw new ProviderCallError('invalid_request', 'Invalid Gemini payload or request', { usage: zeroUsage() });
    }

    if (signal.aborted) {
      throw new ProviderCallError('aborted', 'Gemini call aborted');
    }
    let response: GenerateContentResponse;
    try {
      response = await this.client.models.generateContent(parameters);
    } catch (error) {
      throw mapSdkError(error, signal);
    }

    const usage = mapUsage(response);
    const candidate = response.candidates?.[0];
    const blocked = response.promptFeedback?.blockReason;
    if ((blocked && blocked !== 'BLOCKED_REASON_UNSPECIFIED') || !candidate
      || (candidate.finishReason !== undefined && candidate.finishReason !== FinishReason.STOP
        && candidate.finishReason !== FinishReason.MAX_TOKENS)) {
      throw new ProviderCallError('malformed_response', 'Gemini blocked or omitted the response', { usage });
    }
    // Read text parts directly: the SDK .text getter logs warnings for non-text
    // parts. Thought text is never application output and must not be parsed.
    const text = candidate.content?.parts
      ?.filter((part) => !part.thought && typeof part.text === 'string')
      .map((part) => part.text).join('');
    try {
      if (!text) throw new Error('Empty response');
      return { content: JSON.parse(text) as unknown, usage };
    } catch {
      throw new ProviderCallError('malformed_response', 'Gemini returned invalid JSON', { usage });
    }
  }
}
