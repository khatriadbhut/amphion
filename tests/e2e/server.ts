// Offline browser-test server. This entry point is never used by npm start.
import { createBuilderApp, createAppsApp } from '../../server/app.js';
import { openBuilderDb } from '../../server/db/index.js';
import { seedPeople } from '../../server/auth/people.js';
import { config } from '../../server/config.js';
import { FixtureAiProvider } from '../../server/ai/fixture.js';
import { MeasuredAiProvider } from '../../server/ai/measured-provider.js';
import { SpendLedger } from '../../server/ai/ledger.js';

const db = openBuilderDb(); seedPeople(db);
const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const fixture = new FixtureAiProvider({ resolver: (_i, call) => {
  const job = db.prepare('SELECT request, kind FROM jobs WHERE id = ?').get(call.requestId) as { request: string; kind: string };
  if (job.kind === 'change' && job.request === 'Replace the stock list with Tripod') {
    const content = call.purpose === 'keeper'
      ? { type: 'new', repeats: [], attempts: 0, brief: [], show: [], note: '' }
      : { ops: [{ op: 'set_rows', collection: 'stock', rows: ['{"item":"Tripod"}'] }], code: [], custom: [], note: 'Stock is ready.' };
    return { kind: 'ok', content, usage, delayMs: /slow build/i.test(job.request) ? 2_500 : 35 };
  }
  const questions = /questions/i.test(job.request) ? [{ id: 'audience', header: 'Audience', question: 'Who will see this?', options: [{ label: 'Harmony', description: 'Only Harmony staff open it.' }, { label: 'Prospects', description: 'Shared with people outside Harmony.' }], guess: 0 }, { id: 'history', header: 'History', question: 'Should it keep a history?', options: [{ label: 'Today only', description: 'Shows the latest note.' }, { label: 'Keep history', description: 'Lists every past note by date.' }], guess: 0 }] : [];
  const multi = /multi-piece|tall-piece/i.test(job.request), tall = /tall-piece/i.test(job.request);
  const content = call.purpose === 'plan'
    ? { understood: multi ? 'A multi-piece board' : 'A note for the team', brief: { purpose: 'A note for the team', keepsData: false, source: 'typed_in_numbers', whoSees: 'harmony', outcome: 'Read the note' }, guesses: questions.length ? ['Only your team can open it'] : [], questions, outline: multi ? [{ id: 'a', kind: 'text', size: 'medium', does: 'first' }, { id: 'b', kind: 'text', size: 'medium', does: 'second' }, { id: 'c', kind: 'text', size: 'full', does: 'third' }] : [{ id: 'note', kind: 'text', size: 'full', does: 'a note' }], queries: [], formulas: [], custom: [] }
    : call.purpose === 'keeper' ? { type: /^(why|what|how)\b/i.test(job.request) ? 'question' : 'new', repeats: [], attempts: 0, brief: /^(why|what|how)\b/i.test(job.request) ? [] : [{ op: 'add', list: 'askedFor', line: 'Show the updated note' }], show: [], note: '' }
    : job.kind === 'create' ? (multi
      ? { schema: 1, title: 'Multi board', pieces: [{ id: 'a', kind: 'text', size: 'medium', title: 'Alpha', markdown: tall ? Array.from({ length: 9 }, (_, i) => `Paragraph ${i + 1} of the long policy note that people need to read in full.`).join('\n\n') : 'First block.' }, { id: 'b', kind: 'text', size: 'medium', title: 'Beta', markdown: 'Second block.' }, { id: 'c', kind: 'text', size: 'full', title: 'Notes', markdown: 'Third block.' }], collections: [], logic: [], sample: [] }
      : { schema: 1, title: 'Team note', pieces: [{ id: 'note', kind: 'text', size: 'full', title: 'Note', markdown: 'Ready for the team.' }], collections: [], logic: [], sample: [] })
    : { ops: [{ op: 'replace_piece', piece: JSON.stringify({ id: 'note', kind: 'text', size: 'full', title: 'Note', markdown: 'The updated note.' }) }], code: [], custom: [], note: /^(why|what|how)\b/i.test(job.request) ? 'This app shows the team note.' : 'Updated the note' };
  if (/fail build/i.test(job.request) && (db.prepare('SELECT COUNT(*) FROM jobs WHERE request = ?').pluck().get(job.request) as number) === 1) return { kind: 'error_known_usage', errorCode: 'invalid_request', usage };
  return { kind: 'ok', content, usage, delayMs: /slow build/i.test(job.request) ? 2_500 : 35 };
} });
const provider = new MeasuredAiProvider({ provider: fixture, ledger: new SpendLedger(db), requireOfflineProvider: true });
createBuilderApp(db, { provider }).listen(config.builder.port, config.builder.host);
createAppsApp(db).listen(config.apps.port, config.apps.host);
