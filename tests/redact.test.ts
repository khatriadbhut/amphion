// The session export may change ONLY keys and tokens.
import { describe, it, expect } from 'vitest';
import { redact, secretValuesFromDotenv, REDACTED } from '../scripts/lib/redact.js';

const fakeGoogle = 'AIza' + 'Sy' + 'A'.repeat(33);          // built at runtime: never a real key
const fakeAnthropic = 'sk-ant-' + 'api03-' + 'x'.repeat(40);

describe('redaction', () => {
  it('removes keys wherever they appear', () => {
    for (const s of [`GEMINI_API_KEY=${fakeGoogle}`, `"key":"${fakeGoogle}"`, `?key=${fakeGoogle}&x=1`, `Bearer ${fakeAnthropic}`, `'${fakeGoogle}'`]) {
      const out = redact(s).text;
      expect(out, s).toContain(REDACTED);
      expect(out).not.toContain(fakeGoogle);
      expect(out).not.toContain(fakeAnthropic);
    }
  });

  it('leaves ordinary text byte-for-byte unchanged', () => {
    const samples = [
      'https://www.ycombinator.com/launches/PRi-patientdesk-ai-plus-the-intake-copilot-for-clinics',
      'risk-assessment-for-healthcare-ai-vendors-and-their-subprocessors-2026',
      'eyJhbGciOiJIUzI1NiJ9.M0r7K-sunq6txMeeqjhcfbwwFIclWcsk-QC5mAbCdEfGhIjKlMnOpQrStUvWx',
      'The ask-a-question flow: task-12345678901234567890123456789012345',
    ];
    for (const s of samples) expect(redact(s)).toEqual({ text: s, hits: 0 });
  });

  it('removes the exact .env values, including JSON-escaped copies', () => {
    const odd = 'my-own-secret-value/with+chars"quote';
    const out = redact(`a ${odd} b ${JSON.stringify(odd)} c`, [odd]);
    expect(out.text).not.toContain('my-own-secret-value');
    expect(out.hits).toBe(2);
  });

  it('parses .env values without swallowing inline comments or quotes', () => {
    const env = [
      `GEMINI_API_KEY=${fakeGoogle}   # paid key, $10`,
      `export ANTHROPIC_API_KEY="${fakeAnthropic}"`,
      `GITHUB_TOKEN='ghp_${'a'.repeat(36)}' # comment`,
      'GEMINI_MODEL=gemini-3.8-flash',
      'SHORT_KEY=abc',
      'CUSTOM_TOKEN=abcdefghijklmnop#comment',
    ].join('\n');
    expect(secretValuesFromDotenv(env)).toEqual([fakeGoogle, fakeAnthropic, 'ghp_' + 'a'.repeat(36), 'abcdefghijklmnop#comment', 'abcdefghijklmnop']);
    expect(redact('x CUSTOM_TOKEN=abcdefghijklmnop#comment y', secretValuesFromDotenv(env)).text).not.toContain('abcdefghijklmnop');
  });
});
