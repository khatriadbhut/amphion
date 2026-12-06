/** Manual paid smoke test: node --import tsx scripts/gemini-smoke.ts --yes */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { GeminiProvider } from '../server/ai/gemini.js';
import { MeasuredAiError, MeasuredAiProvider } from '../server/ai/measured-provider.js';
import { RequestBudget } from '../server/ai/budget.js';
import { SpendLedger } from '../server/ai/ledger.js';

async function main(): Promise<void> {
  // Check consent before reading credentials, constructing a client, or opening DBs.
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] !== '--yes') {
    throw new Error('This sends one paid Gemini request. Run with --yes to proceed.');
  }

  let apiKey: string | undefined;
  try {
    apiKey = parse(fs.readFileSync(new URL('../.env', import.meta.url))).GEMINI_API_KEY?.trim();
  } catch {
    throw new Error('Set GEMINI_API_KEY in the repository .env before running this smoke test.');
  }
  if (!apiKey) throw new Error('Set GEMINI_API_KEY in the repository .env before running this smoke test.');

  // Defer DB/config imports until consent and credentials are checked.
  const { openBuilderDb } = await import('../server/db/index.js');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'amphion-gemini-smoke-'));
  let db: ReturnType<typeof openBuilderDb> | undefined;
  try {
    db = openBuilderDb(path.join(directory, 'smoke.sqlite'));
    const measured = new MeasuredAiProvider({
      provider: new GeminiProvider(new GoogleGenAI({ apiKey, vertexai: false })),
      ledger: new SpendLedger(db, 8),
    });
    // No retries, loops, tools, or continuation: exactly one tiny generation.
    const result = await measured.execute({
      requestId: 'gemini_smoke',
      purpose: 'plan',
      model: 'gemini-3.8-flash',
      maxInputTokens: 1024,
      maxOutputTokens: 64,
      thinking: 'low', // 3.8 Flash rejects 'minimal'
      payload: {
        system: 'Return only JSON matching the response schema.',
        request: 'Reply with {"ok":true}.',
        responseSchema: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
          additionalProperties: false,
        },
      },
    }, { budget: new RequestBudget({ kind: 'create' }) });
    // Print only accounting, never the key, prompt, or generated content.
    console.log(JSON.stringify({ model: result.model, usage: result.usage, costNano: result.costNano, costUsd: result.costNano / 1e9 }, null, 2));
  } finally {
    db?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  // SDK/provider diagnostics remain in memory; the CLI prints finite codes only.
  const message = error instanceof MeasuredAiError
    ? `Gemini smoke failed (${error.errorCode}).`
    : error instanceof Error && (
      error.message.startsWith('This sends one paid Gemini request.')
      || error.message.startsWith('Set GEMINI_API_KEY in the repository .env')
    ) ? error.message : 'Gemini smoke failed.';
  console.error(message);
  process.exitCode = 1;
});
