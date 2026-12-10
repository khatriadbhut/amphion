// Everything Gemini reads. Written by Claude (prompt text = product design); the orchestrator only calls these.
// Order inside every call (decision C + H): system rules → stable prefix (kit manual + examples, byte-identical,
// cached) → the person's words (USER, framed as requirements) → untrusted, source-labelled data (JSON).
// The adapter (server/ai/gemini.ts) assembles the parts in exactly that order.

import type { AppSpec } from '../../shared/app-spec.js';
import type { Plan } from './contract.js';
import { RULES } from './text/rules.js';
import { KIT_MANUAL } from './text/kit-manual.js';
import { examplesBlock } from './text/examples-block.js';
import { GEMINI_ADDON } from './text/gemini-addon.js';
import { KEEPER_RULES, KEEPER_EXAMPLES } from './text/keeper.js';
import { QUERIES } from '../company/queries.js';
import { DATA_CLOCK } from '../apps/sample-data.js';

export interface PromptParts {
  system: string;
  stablePrefix: string;
  request: string;
  untrusted?: Record<string, unknown>;
}

export interface Exchange { message: string; note: string; failed?: boolean }
export interface Answer { question: string; answer: string }

/** Byte-identical across every Flash call of a deployment (cache hit). Changing it is a decision to log. */
let prefix: string | undefined;
export function stablePrefix(): string {
  prefix ??= [KIT_MANUAL, catalogueText(), examplesBlock(), GEMINI_ADDON].filter(Boolean).join('\n\n');
  return prefix;
}

function catalogueText(): string {
  return ['## Company data (named queries; read-only; use only these names)',
    ...QUERIES.map((q) => `- ${q.name}(${q.params.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join(', ')}): ${q.description} Columns: ${q.columns.map((c) => `${c.name}: ${c.type}${c.type === 'select' ? ` [${c.values?.join(', ')}]` : ''}`).join(', ')}.${q.patientDetails ? ' Contains patient details.' : ''}`),
  ].join('\n');
}

const STAGE: Record<string, string> = {
  plan: 'TASK: PLAN. Answer with the plan only. Do not build yet.',
  build: 'TASK: BUILD. Answer with the whole app, following the plan exactly: the same pieces, in the same order, with the same ids.',
  custom: 'TASK: WRITE ONE CUSTOM PIECE. Answer with its code only.',
  edit: 'TASK: CHANGE THE APP. Answer with the smallest set of operations and code edits that does what the person asked. Change nothing else.',
};

// ---------------------------------------------------------------- calls
export function planPrompt(i: { request: string; answers?: Answer[]; available?: string }): PromptParts {
  return {
    system: RULES,
    stablePrefix: stablePrefix(),
    request: [STAGE.plan, i.available ?? 'Available outside sites and connections: none.', '', 'What the person asked for:', i.request,
      ...(i.answers?.length ? ['', 'They answered your questions. Return a plan with an outline using these answers and ask nothing more.', ...i.answers.map((a) => `- ${a.question} → ${a.answer}`)] : [])].join('\n'),
  };
}

export function buildPrompt(i: { request: string; plan: Plan; answers?: Answer[]; available?: string }): PromptParts {
  return {
    system: RULES,
    stablePrefix: stablePrefix(),
    request: [STAGE.build, `Today is ${DATA_CLOCK} (write sample rows around this date).`, i.available ?? 'Available outside sites and connections: none.', '', 'What the person asked for:', i.request,
      ...(i.answers?.length ? ['', 'Their answers:', ...i.answers.map((a) => `- ${a.question} → ${a.answer}`)] : []),
      ...(i.plan.dataShape ? ['', 'Custom pieces read the planned dataShape. Preserve its collection IDs, field IDs, types, select options, and calculator input IDs.'] : [])].join('\n'),
    // the plan is OUR earlier output, but it was shaped by the person's words: pass it as labelled data
    untrusted: { source: 'your_plan', plan: i.plan },
  };
}

export function customPiecePrompt(i: {
  piece: { id: string; purpose: string }; request?: string; answers?: Answer[]; available?: string;
} & ({ app: AppSpec } | { plan: Plan })): PromptParts {
  const planned = 'plan' in i;
  return {
    system: RULES,
    stablePrefix: stablePrefix(),
    request: [STAGE.custom, '', `Write piece "${i.piece.id}": ${i.piece.purpose}`,
      ...(planned ? ['The app is being built from the plan. Use its collection field IDs and calculator input IDs from dataShape and the listed query columns.'] : []),
      ...(i.available ? [i.available] : []),
      ...(i.request ? ['', 'What the person asked for:', i.request] : []),
      ...(i.answers?.length ? ['', 'Their answers:', ...i.answers.map(a => `- ${a.question} → ${a.answer}`)] : [])].join('\n'),
    untrusted: planned ? { source: 'your_plan', plan: {
      understood: i.plan.understood, outline: i.plan.outline, queries: i.plan.queries, dataShape: i.plan.dataShape,
      formulas: i.plan.formulas.map(({ id, inPlainWords }) => ({ id, inPlainWords })),
    } } : { source: 'the_app_so_far', app: summarizeApp(i.app) },
  };
}

/** A repair: the same task again with the exact problems. Problems are OUR checker's words, but may quote app content. */
export function repairPrompt(i: { stage: 'plan' | 'build' | 'custom' | 'edit'; original: PromptParts; previous: unknown; problems: string[] }): PromptParts {
  return {
    ...i.original,
    request: [i.original.request, '', 'Your previous answer had these problems. Answer again IN FULL with them fixed, changing nothing else:',
      ...i.problems.slice(0, 12).map((p) => `- ${p.slice(0, 400)}`)].join('\n'),
    untrusted: { ...(i.original.untrusted ?? {}), previous_answer: i.previous },
  };
}

export function editPrompt(i: { app: AppSpec; exchanges: Exchange[]; keeperNote?: string; request: string; available?: string }): PromptParts {
  const piece = { id: 'weekly_view', kind: 'custom', size: 'full', title: 'Weekly view', purpose: 'Show the weekly totals as a diagram.' };
  const encodingExample = { ops: [{ op: 'add_piece', piece: JSON.stringify(piece), at: { position: 'top' } }],
    code: [], custom: [{ id: piece.id, purpose: piece.purpose }], note: 'Added the weekly view.' };
  return {
    system: RULES,
    stablePrefix: stablePrefix(),
    request: [STAGE.edit, i.available ?? 'Available outside sites and connections: none.',
      'In add_piece and replace_piece, piece is a JSON string. Inside that string, every custom piece must have a non-empty purpose. For each new custom piece, also put its id and purpose in the top-level custom writer list.',
      `Example of the encoding for a new custom piece: ${JSON.stringify(encodingExample)}`,
      'Use set_rows to replace a collection’s draft starting rows when asked or when the person supplies a new list. Supply collection as the collection id and rows as an ordered array of JSON object strings keyed by its field ids. Give an empty array only when the person asks to clear the draft rows. If the replacement rows have yet to arrive, ask for them. Use set_collection for schema changes. set_rows never changes published data.',
      'In data_shape, sampleRows counts draft rows and realRows counts saved real rows. sampleExamples are made-up draft examples. providedRows counts draft rows the person supplied, and providedExamples (when present) lists them in order. To add rows to any collection, use add_rows with only the new rows; every existing row stays. To change a value in or remove one of the person’s rows, send set_rows with the whole list, changed only as asked: keep each kept row’s _ref and leave "[kept]" values exactly as they are; new rows have no _ref. If providedExamples is shorter than providedRows, do not use set_rows: say they can change that row directly in Data. realExamples, when present, are saved real rows. Each list shows at most five rows, so use the counts to answer how many rows exist and say which source you are describing. Keep row values out of the app design and change notes.',
      `Today in the draft is ${DATA_CLOCK}. Preserve the dates the person supplied.`,
      '', 'What the person asked for now:', i.request].join('\n'),
    // The harness attaches data_shape at dispatch, after checking the current permission.
    untrusted: { source: 'the_current_app', app: i.app, recent_exchanges: i.exchanges, memory_note: i.keeperNote ?? '' },
  };
}

export function keeperPrompt(i: { brief: AppSpec['brief']; exchanges: Exchange[]; message: string }): PromptParts {
  return {
    system: KEEPER_RULES,
    stablePrefix: KEEPER_EXAMPLES,
    request: ['The new message:', i.message].join('\n'),
    untrusted: { source: 'app_memory', brief: i.brief, exchanges: i.exchanges.map((e, n) => ({ n, ...e })) },
  };
}

/** What a custom piece needs to know about the app: data sources, input and piece ids, logic names. Never rows. */
export function summarizeApp(app: AppSpec) {
  return {
    title: app.title,
    collections: app.collections.map((c) => ({ id: c.id, fields: c.fields.map((f) => ({ id: f.id, type: f.type, options: f.options })) })),
    inputs: app.pieces.flatMap(p => p.kind === 'inputs' ? p.fields.map(({ id, type, options }) => ({ id, type, options })) : []),
    queries: app.capabilities.queries,
    pieces: app.pieces.map((p) => ({ id: p.id, kind: p.kind })),
    logic: app.logic.map((l) => ({ id: l.id, returns: l.returns })),
  };
}
