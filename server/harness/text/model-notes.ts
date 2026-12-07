// Model-specific notes, appended to the system prompt ONLY for that model's calls, so the shared prompts (and the
// measured Gemini results) stay byte-identical. Each line restates a rule Amphion already has, in the reading the
// shared prompt intends; it never grants anything new. Added after the first measured Haiku run (7 Dec): Haiku read
// "decline when no query provides the data" as "decline any data people would type in", refused changes that add a
// field, declined vague requests instead of asking, reworded planned ids, and overran text limits.
import type { AiModelId } from '../../ai/types.js';

const CLAUDE = `

# Reading these rules (notes for this model)
- "Decline when no query provides the data" is about LIVE company numbers. Anything people know and can type in
  (portals and their status, contract dates, payer rules, owners, notes) is the app's own saved records: build a
  collection with a form and a table or queue. Decline only for live company data no query provides, or for a site or
  connection that isn't listed as available.
- A change can add, rename or remove fields, add select options, and add a whole new collection: send set_collection
  with the complete collection (keep existing field ids). Never decline a change because it needs a new field,
  option or collection.
- A request that doesn't say what the app is for or what it tracks gets questions (in the plan), not a decline.
- Copy ids, never reword them: every piece and formula id in the app is exactly the one in the plan, and each formula
  returns exactly the plan's example results for the example inputs.
- Respect every length limit written in the schema's descriptions; decline reasons and alternatives stay under 240
  characters.`;

export function modelNotes(model: AiModelId): string {
  return model.startsWith('claude-') ? CLAUDE : '';
}
