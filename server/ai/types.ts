/**
 * Shared types and strict allowlists for Amphion's AI measurement layer.
 * No provider SDKs, config keys, or prompt persistence belong here.
 */

export const AI_PURPOSES = [
  'plan',
  'build',
  'custom_piece',
  'repair',
  'keeper',
] as const;
export type AiPurpose = (typeof AI_PURPOSES)[number];

export const AI_PROVIDERS = ['gemini', 'anthropic', 'fixture'] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const FIXTURE_PROVIDER: AiProviderId = 'fixture';
export const FIXTURE_MODEL = 'fixture-offline' as const;

export const AI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'claude-haiku-5-5',
  'claude-sonnet-5-5',
  FIXTURE_MODEL,
] as const;
export type AiModelId = (typeof AI_MODELS)[number];

export const THINKING_LEVELS = ['minimal', 'low', 'medium'] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export const AI_CALL_STATUSES = ['reserved', 'ok', 'failed'] as const;
export type AiCallStatus = (typeof AI_CALL_STATUSES)[number];

/**
 * Finite error code allowlist. Raw provider exception strings must NEVER
 * be written to ai_calls.error or operational logs.
 */
export const AI_ERROR_CODES = [
  'invalid_request',
  'spend_cap_exceeded',
  'budget_exhausted',
  'pre_aborted',
  'timeout',
  'aborted',
  'provider_error',
  'provider_unavailable',
  'rate_limited',
  'credits_exhausted',
  'invalid_usage',
  'usage_overrun',
  'malformed_response',
  'not_dispatched',
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export const NOT_DISPATCHED_ERROR_CODES = [
  'not_dispatched',
  'pre_aborted',
  'budget_exhausted',
  'invalid_request',
] as const;
export type NotDispatchedErrorCode = (typeof NOT_DISPATCHED_ERROR_CODES)[number];

export const OPAQUE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function isAiPurpose(value: unknown): value is AiPurpose {
  return typeof value === 'string' && (AI_PURPOSES as readonly string[]).includes(value);
}

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && (AI_PROVIDERS as readonly string[]).includes(value);
}

export function isAiModelId(value: unknown): value is AiModelId {
  return typeof value === 'string' && (AI_MODELS as readonly string[]).includes(value);
}

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return typeof value === 'string' && (THINKING_LEVELS as readonly string[]).includes(value);
}

export function isAiErrorCode(value: unknown): value is AiErrorCode {
  return typeof value === 'string' && (AI_ERROR_CODES as readonly string[]).includes(value);
}

export function isNotDispatchedErrorCode(value: unknown): value is NotDispatchedErrorCode {
  return (
    typeof value === 'string' &&
    (NOT_DISPATCHED_ERROR_CODES as readonly string[]).includes(value)
  );
}

export function isValidOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && OPAQUE_ID_PATTERN.test(value);
}

/**
 * Token counts reported by a provider call.
 * - cachedInputTokens is a SUBSET of inputTokens (0 <= cachedInputTokens <= inputTokens).
 * - outputTokens INCLUDES thinking tokens once only (never double-counted).
 */
export interface AiUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

/**
 * Hard token bounds reserved before dispatch.
 * maxOutputTokens is a HARD COMBINED output + thinking token bound that any
 * future live provider adapter MUST enforce on the upstream request.
 */
export interface TokenBounds {
  maxInputTokens: number;
  maxOutputTokens: number;
}

/**
 * Provider-agnostic AI request.
 * `payload` is held strictly in memory and never logged or persisted to ai_calls.
 */
export interface AiRequest {
  requestId: string;
  appId?: string | null;
  purpose: AiPurpose;
  model: AiModelId;
  maxInputTokens: number;
  maxOutputTokens: number;
  thinking: ThinkingLevel;
  payload: unknown;
}

export interface AiProviderResult {
  content: unknown;
  usage: AiUsage;
}

/**
 * Narrow provider interface.
 * Implementations MUST declare their offline identity explicitly so offline/fixture
 * execution can never accidentally invoke a live paid provider.
 */
export interface AiProvider {
  readonly id: AiProviderId;
  readonly offline: boolean;
  generate(request: AiRequest, signal: AbortSignal): Promise<AiProviderResult>;
}

/**
 * Typed error that providers may throw to convey an allowlisted error code and,
 * when known by the provider, measured token usage.
 * The `message` is for in-memory diagnostics only and is NEVER persisted to SQLite.
 */
export class ProviderCallError extends Error {
  readonly errorCode: AiErrorCode;
  readonly usage?: AiUsage;
  /** The provider's own explanation of a rejected request (e.g. an unsupported schema), for repair
   *  and developers. IN MEMORY ONLY: never written to the ledger or logs (decision F). */
  readonly diagnostic?: string;

  constructor(
    errorCode: AiErrorCode,
    message: string = errorCode,
    options?: { usage?: AiUsage; cause?: unknown; diagnostic?: string },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ProviderCallError';
    this.errorCode = errorCode;
    this.usage = options?.usage;
    this.diagnostic = options?.diagnostic;
  }
}

export function assertOfflineProvider(provider: AiProvider): void {
  if (!provider || typeof provider !== 'object' || provider.offline !== true) {
    throw new Error('Offline execution requires a provider with offline === true');
  }
}
