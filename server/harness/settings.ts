import type { ThinkingLevel } from '../ai/types.js';

export const THINKING = {
  plan: 'low', // Measured medium planning takes 15–27 s of the 30 s create budget.
  build: 'low',
  edit: 'low',
  custom: 'medium',
  keeper: 'minimal',
} as const satisfies Record<string, ThinkingLevel>;

export const KEEPER_TIMEOUT_MS = { gemini: 1_500, anthropic: 2_500 } as const;
