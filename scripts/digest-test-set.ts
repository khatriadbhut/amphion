/** Compact digest of a live test-set run, for judging the semantic checks: one block per app run. */
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2]; if (!dir) throw new Error('usage: digest-test-set <test-results/live-…>');
const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
for (const r of rows) {
  const head = `### ${r.case} #${r.run} ${r.phase} → ${r.outcome}${r.allowedOutcome ? '' : ' (NOT ALLOWED)'}${r.questionsAsked ? ' (asked questions)' : ''}`;
  if (r.outcome !== 'app') { console.log(`${head}\n  ${r.decline ? `decline: ${r.decline.reason}${r.decline.alternative ? ` | alt: ${r.decline.alternative}` : ''}` : `error: ${r.error ?? '—'}`}\n`); continue; }
  const f = path.join(dir, `${r.case}-${r.run}-${r.phase}.json`); if (!fs.existsSync(f)) { console.log(`${head}\n  (no spec)\n`); continue; }
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  const pieces = s.pieces.map((p: any) => `${p.kind}:${p.title ?? ''}${p.source?.query ? `[q ${p.source.query}]` : p.source?.collection ? `[c ${p.source.collection}]` : ''}${p.highlight ? ` hl(${p.highlight.field} ${p.highlight.op} ${p.highlight.value ?? ''})` : ''}${p.tabs ? ` tabs(${p.tabs.map((t: any) => t.label).join('/')})` : ''}${p.items ? ` items(${p.items.map((i: any) => i.label).join(' / ')})` : ''}${p.actions?.length ? ` actions(${p.actions.map((a: any) => a.label).join('/')})` : ''}`).join(' | ');
  const cols = (s.collections ?? []).map((c: any) => `${c.id}{${c.fields.map((x: any) => `${x.id}:${x.type}${x.options ? `[${x.options.join(',')}]` : ''}${x.patientDetail ? '*PHI' : ''}`).join(', ')}}`).join(' ');
  console.log(`${head}\n  title: ${s.title} — ${s.subtitle ?? ''}\n  pieces: ${pieces}\n  data: ${cols || '—'} queries: ${(s.capabilities?.queries ?? []).join(',') || '—'}\n  logic: ${(s.logic ?? []).map((l: any) => l.id).join(', ')}\n  auto: ${JSON.stringify(r.autoChecks)}  judge: ${r.toJudge.join(', ')}\n`);
}
