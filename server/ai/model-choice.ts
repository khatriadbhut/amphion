// The AI model each person builds with (Settings). Fixed at the start of each job; recorded in its meta.
import { z } from 'zod';
import type { Express } from 'express';
import type { DB } from '../db/index.js';
import { requirePerson } from '../auth/sessions.js';
import type { AiModelId } from './types.js';

export const MODEL_CHOICES = ['gemini', 'claude-haiku', 'claude-sonnet'] as const;
export type ModelChoice = (typeof MODEL_CHOICES)[number];

/** main = plan/build/edit/custom pieces; keeper = the small memory call after a change. */
export const MODELS: Record<ModelChoice, { main: AiModelId; keeper: AiModelId; provider: 'gemini' | 'anthropic'; label: string; note: string }> = {
  gemini: { main: 'gemini-3.8-flash', keeper: 'gemini-3.5-flash-lite', provider: 'gemini', label: 'Gemini 3.8 Flash', note: 'Default · measured in the test set' },
  'claude-haiku': { main: 'claude-haiku-5-5', keeper: 'claude-haiku-5-5', provider: 'anthropic', label: 'Claude Haiku 5.5', note: 'Fast · lowest cost' },
  'claude-sonnet': { main: 'claude-sonnet-5-5', keeper: 'claude-haiku-5-5', provider: 'anthropic', label: 'Claude Sonnet 5.5', note: 'Careful · about 20× the cost of Haiku' },
};

export function choiceOf(db: DB, userId: string): ModelChoice {
  const v = db.prepare('SELECT ai_model FROM users WHERE id = ?').pluck().get(userId) as string | undefined;
  return (MODEL_CHOICES as readonly string[]).includes(v ?? '') ? (v as ModelChoice) : 'gemini';
}

export function mountModelChoice(app: Express, db: DB, available: (p: 'gemini' | 'anthropic') => boolean) {
  const view = (userId: string) => ({
    choice: choiceOf(db, userId),
    options: MODEL_CHOICES.map((id) => ({ id, label: MODELS[id].label, note: MODELS[id].note,
      available: available(MODELS[id].provider), reason: available(MODELS[id].provider) ? undefined : 'No key for this provider on the server.' })),
  });
  app.get('/api/me/ai-model', requirePerson, (req, res) => res.json(view(req.person!.id)));
  app.put('/api/me/ai-model', requirePerson, (req, res) => {
    const body = z.object({ choice: z.enum(MODEL_CHOICES) }).strict().safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ error: 'Pick one of the listed models.' });
    if (!available(MODELS[body.data.choice].provider)) return res.status(409).json({ error: 'That model isn’t set up on this server.' });
    db.prepare('UPDATE users SET ai_model = ? WHERE id = ?').run(body.data.choice, req.person!.id);
    res.json(view(req.person!.id));
  });
}
