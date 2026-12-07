// One real plan call through the project ledger; prints the seconds it took (for deciding when Gemini is healthy).
import fs from 'node:fs';
import { parse } from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { GeminiProvider, MeasuredAiProvider, RequestBudget, SpendLedger } from '../server/ai/index.js';
import { openBuilderDb } from '../server/db/index.js';
import { PlanSchema, geminiSchema } from '../server/harness/contract.js';
import { planPrompt } from '../server/harness/prompts.js';
const db = openBuilderDb();
const ai = new MeasuredAiProvider({ provider: new GeminiProvider(new GoogleGenAI({ apiKey: parse(fs.readFileSync('.env')).GEMINI_API_KEY!.trim() })), ledger: new SpendLedger(db, 8) });
const t = Date.now();
try { await ai.execute({ requestId: `probe_plan_${t}`, purpose: 'plan', model: 'gemini-3.8-flash', maxInputTokens: 30000, maxOutputTokens: 6000, thinking: 'low', payload: { ...planPrompt({ request: 'A checklist for setting up a new customer fax line: each step, who owns it, done or not.' }), responseSchema: geminiSchema(PlanSchema) } }, { budget: new RequestBudget({ kind: 'create', activeLimitMs: 60_000 }) }); console.log(((Date.now() - t) / 1000).toFixed(1)); }
catch { console.log('999'); }
db.close();
