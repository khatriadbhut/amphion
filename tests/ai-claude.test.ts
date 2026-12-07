import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { ClaudeProvider, fitsStructuredOutput } from '../server/ai/claude.js';
import { getModelRatesNano } from '../server/ai/pricing.js';
import { ProviderCallError } from '../server/ai/types.js';
import { PlanSchema, BuildSchema, EditSchema, KeeperSchema, geminiSchema } from '../server/harness/contract.js';
import { createBuilderApp } from '../server/app.js';
import { openBuilderDb } from '../server/db/index.js';
import { seedPeople } from '../server/auth/people.js';
import { config, builderOrigin } from '../server/config.js';
import { MeasuredAiProvider, SpendLedger } from '../server/ai/index.js';
import { inject } from './helpers/http.js';

const usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 5 };
const message = (text: string, extra: Record<string, unknown> = {}) => ({ id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }], usage, ...extra });
function fake(reply: unknown) { const seen: any[] = []; return { seen, p: new ClaudeProvider({ messages: { create: (async (params: any) => { seen.push(params); if (reply instanceof Error) throw reply; return reply; }) as any } }) }; }
const req = (over: Record<string, unknown> = {}) => ({ requestId: 'r1', purpose: 'plan', model: 'claude-haiku-5-5', maxInputTokens: 100_000, maxOutputTokens: 12_000, thinking: 'low', payload: { system: 'S', request: 'Make a list', untrusted: { request: 'x' }, responseSchema: geminiSchema(PlanSchema) }, ...over }) as any;
const sig = () => new AbortController().signal;

describe('Claude provider', () => {
  it('enforces small schemas through Claude; the build schema goes in the prompt (too many optional fields, open maps)', () => {
    for (const s of [PlanSchema, EditSchema, KeeperSchema]) expect(fitsStructuredOutput(geminiSchema(s))).toBe(true);
    expect(fitsStructuredOutput(geminiSchema(BuildSchema))).toBe(false);
  });
  it('sends one generation: system, trust-marked untrusted data, effort + adaptive thinking, enforced format; reads only text, maps usage', async () => {
    const { p, seen } = fake(message('{"a":1}'));
    const r = await p.generate(req(), sig());
    expect(r.content).toEqual({ a: 1 });
    expect(r.usage).toEqual({ inputTokens: 105, cachedInputTokens: 5, outputTokens: 20 });
    const q = seen[0];
    expect(q.model).toBe('claude-haiku-5-5'); expect(q.max_tokens).toBe(12_000); expect(q.system).toBe('S');
    expect(q.thinking).toEqual({ type: 'adaptive' }); expect(q.output_config.effort).toBe('low');
    expect(q.output_config.format.type).toBe('json_schema');
    expect(JSON.parse(q.messages[0].content.at(-1).text)).toEqual({ untrusted: true, data: { request: 'x' } });
    expect(q).not.toHaveProperty('temperature');
  });
  it('build schema: no enforced format, the schema goes in the system prompt; a fenced answer still parses', async () => {
    const { p, seen } = fake(message('Here:\n```json\n{"b":2}\n```'));
    const r = await p.generate(req({ purpose: 'build', payload: { system: 'S', request: 'x', responseSchema: geminiSchema(BuildSchema) } }), sig());
    expect(r.content).toEqual({ b: 2 }); expect(seen[0].output_config).not.toHaveProperty('format'); expect(seen[0].system).toMatch(/JSON Schema exactly/);
  });
  it('minimal thinking turns thinking off per model (Haiku disabled, Sonnet between_tools)', async () => {
    const h = fake(message('{}')); await h.p.generate(req({ thinking: 'minimal' }), sig()); expect(h.seen[0].thinking).toEqual({ type: 'disabled' });
    const s = fake(message('{}')); await s.p.generate(req({ thinking: 'minimal', model: 'claude-sonnet-5-5' }), sig()); expect(s.seen[0].thinking).toEqual({ type: 'between_tools' });
  });
  it('refusal and broken JSON are malformed responses that still carry usage; unknown models never dispatch', async () => {
    await expect(fake(message('{}', { stop_reason: 'refusal' })).p.generate(req(), sig())).rejects.toMatchObject({ errorCode: 'malformed_response', usage: { outputTokens: 20 } });
    await expect(fake(message('not json')).p.generate(req(), sig())).rejects.toMatchObject({ errorCode: 'malformed_response' });
    const f = fake(message('{}')); await expect(f.p.generate(req({ model: 'gemini-3.8-flash' }), sig())).rejects.toMatchObject({ errorCode: 'invalid_request' }); expect(f.seen).toHaveLength(0);
  });
  it('maps SDK errors to the allowlisted codes', async () => {
    const h = new Headers();
    const cases: [unknown, string][] = [
      [new Anthropic.RateLimitError(429, { error: { type: 'rate_limit_error' } }, 'x', h), 'rate_limited'],
      [new Anthropic.InternalServerError(529, { error: { type: 'overloaded_error' } }, 'x', h), 'provider_unavailable'],
      [new Anthropic.AuthenticationError(401, {}, 'x', h), 'provider_unavailable'],
      [new Anthropic.BadRequestError(400, { error: { type: 'billing_error' } }, 'x', h), 'credits_exhausted'],
      [new Anthropic.BadRequestError(400, { error: { type: 'invalid_request_error', message: 'bad schema' } }, 'x', h), 'invalid_request'],
      [new Anthropic.APIConnectionError({ message: 'net' }), 'provider_error'],
    ];
    for (const [err, code] of cases) {
      const e = await fake(err).p.generate(req(), sig()).then(() => undefined, (x) => x);
      expect(e).toBeInstanceOf(ProviderCallError); expect(e.errorCode).toBe(code);
    }
  });
  it('prices Claude from the skill tables, never doubled in 2027', () => {
    expect(getModelRatesNano('claude-haiku-5-5', { asOf: '2027-06-01' })).toEqual({ inputNanoPerToken: 100, cachedInputNanoPerToken: 10, outputNanoPerToken: 500 });
    expect(getModelRatesNano('claude-sonnet-5-5')).toEqual({ inputNanoPerToken: 2000, cachedInputNanoPerToken: 100, outputNanoPerToken: 10000 });
  });
});

describe('Settings → AI model', () => {
  it('each person picks their model; unavailable providers are refused; the default is Gemini', async () => {
    const db = openBuilderDb(':memory:'); seedPeople(db);
    const ledger = new SpendLedger(db);
    const claude = new MeasuredAiProvider({ provider: new ClaudeProvider({ messages: { create: (async () => message('{}')) as any } }), ledger });
    const headers = { host: `${config.builder.host}:${config.builder.port}`, origin: builderOrigin() };
    const login = async (app: any, userId: string) => String((await inject(app, { path: '/api/login', method: 'POST', body: { userId }, headers })).headers['set-cookie']![0]).split(';')[0];
    const withClaude = createBuilderApp(db, { claude });
    const maya = await login(withClaude, 'usr_maya');
    const get = await inject(withClaude, { path: '/api/me/ai-model', headers: { ...headers, cookie: maya } });
    expect(JSON.parse(get.body).choice).toBe('gemini');
    const put = await inject(withClaude, { path: '/api/me/ai-model', method: 'PUT', body: { choice: 'claude-haiku' }, headers: { ...headers, cookie: maya } });
    expect(JSON.parse(put.body).choice).toBe('claude-haiku');
    expect(db.prepare("SELECT ai_model FROM users WHERE id = 'usr_maya'").pluck().get()).toBe('claude-haiku');
    expect(db.prepare("SELECT ai_model FROM users WHERE id = 'usr_raj'").pluck().get()).toBe('gemini');
    const bad = await inject(withClaude, { path: '/api/me/ai-model', method: 'PUT', body: { choice: 'gpt' }, headers: { ...headers, cookie: maya } });
    expect(bad.status).toBe(400);
    const noClaude = createBuilderApp(db, {});
    const raj = await login(noClaude, 'usr_raj');
    const refused = await inject(noClaude, { path: '/api/me/ai-model', method: 'PUT', body: { choice: 'claude-sonnet' }, headers: { ...headers, cookie: raj } });
    expect(refused.status).toBe(409);
    db.close();
  });
});

describe('model notes', () => {
  it('only Claude calls get the notes; Gemini prompts stay byte-identical to the measured ones', async () => {
    const { modelNotes } = await import('../server/harness/text/model-notes.js');
    expect(modelNotes('gemini-3.8-flash')).toBe(''); expect(modelNotes('gemini-3.5-flash-lite')).toBe('');
    expect(modelNotes('claude-haiku-5-5')).toMatch(/LIVE company numbers/); expect(modelNotes('claude-sonnet-5-5')).toBe(modelNotes('claude-haiku-5-5'));
  });
});
