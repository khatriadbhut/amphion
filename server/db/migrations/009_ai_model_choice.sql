-- Each person picks the AI model that builds and changes their apps (Settings). Default: Gemini 3.8 Flash.
ALTER TABLE users ADD COLUMN ai_model TEXT NOT NULL DEFAULT 'gemini' CHECK (ai_model IN ('gemini', 'claude-haiku', 'claude-sonnet'));
