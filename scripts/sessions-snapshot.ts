// Copies every coding-agent session of this project, unedited except for removed keys.
//   npm run sessions:snapshot            → data/sessions-snapshot/   (ignored by git; a safety copy)
//   npm run sessions:snapshot -- --export → sessions/                (the hand-in folder)
//
// Included:
//   • Claude Code: the planning/build session (332eb488…) + its subagents, and any session started in this repo
//     (if a single redacted .jsonl exceeds 95 MB, it is split verbatim on line boundaries so GitHub's 100 MB limit accepts it)
//   • Codex: every session whose cwd was that session's scratchpad or this repo/worktrees, plus the 6 Harmony
//     sessions started in the home folder (5 Dec handoff + 4 research agents, 6 Dec step-4a / Amphion-Handoff session)
//   • Antigravity CLI: all 16 verified Harmony/Amphion sessions — full unedited transcript_full.jsonl plus the raw
//     conversation SQLite .db snapshots from ~/.gemini/antigravity-cli/conversations/
// Only API keys and tokens are replaced (with [REDACTED-KEY]); nothing else is changed.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../server/config.js';
import { redact, secretValuesFromDotenv } from './lib/redact.js';

const HOME = os.homedir();
const PLANNING_SESSION = '332eb488-cb53-4b1c-91c2-68ef685f6adc';
const CLAUDE_PROJECTS = path.join(HOME, '.claude', 'projects');
const CODEX_SESSIONS = path.join(HOME, '.codex', 'sessions');
const AGY_CLI = path.join(HOME, '.gemini', 'antigravity-cli');
const REPO_DIR_KEY = config.root.replace(/[/.]/g, '-'); // how Claude Code names a project's session folder
const MAX_SINGLE_FILE_BYTES = 97 * 1024 * 1024; // stay safely under GitHub's 100 MiB file cap

// Verified Harmony/Amphion Codex sessions that were run from $HOME rather than repos/amphion*
const EXTRA_CODEX_FILES = new Set([
  'rollout-2026-12-05T17-53-28-01a24628-cafd-7122-b27d-fa068bd1fd61.jsonl', // 5 Dec: Harmony-Claude-Handoff.txt
  'rollout-2026-12-05T17-56-48-01a2462b-d959-7c33-9558-39b9601cc624.jsonl', // 5 Dec: research agent 1
  'rollout-2026-12-05T17-56-57-01a2462b-fae9-7650-98e8-208f2324df40.jsonl', // 5 Dec: research agent 2
  'rollout-2026-12-05T17-57-04-01a2462c-16d9-7f71-9fac-de999ddf0b11.jsonl', // 5 Dec: research agent 3
  'rollout-2026-12-05T17-59-45-01a2462e-8bef-7df3-8fce-82fbfc4692fd.jsonl', // 5 Dec: research agent 4
  'rollout-2026-12-06T19-23-35-01a24ba1-aaa6-7b83-bba8-d7eee7d99377.jsonl', // 6 Dec: step 4a (a68b24b) + Antigravity handoffs
]);

// Verified Harmony/Amphion Antigravity CLI conversation IDs (excludes unrelated PayU/other conversations)
const AGY_IDS = [
  '4b9e504f-6f6d-4731-922f-9c262a6bae68', // 6 Dec: step 4a implementation
  '8feee773-ce78-45f0-96f8-5c634d532f41', // 6 Dec: gemini-adapter attempt
  '0aec9796-c16f-40a3-90e2-d9e140a36bbe', // 6 Dec: gemini-adapter retry
  'edfdf226-4cab-4990-a74e-c67de0caa815', // 6 Dec: gemini-adapter retry
  '18aa33db-7834-4282-9e6b-556e5d3b5a5a', // 6 Dec: gemini-adapter retry
  'bbd4ced9-834f-4de0-9738-01954a452d6b', // 6 Dec: README screenshots & hand-in email
  'd46a8c0d-1cbc-4ac3-8580-c083ea3712dc', // 7 Dec: version-management backend
  'b84ab8f8-eb89-4e96-af0d-78a90cb11560', // 7 Dec: integration brief
  '2a750554-fe2e-4bba-a1f6-e818ecbb44f6', // 7 Dec: accounting corrections
  '5b3b938b-8013-4f26-b348-2ebca1c4756c', // 7 Dec: dark-kit attempt
  '9c4dd8d1-48ae-4c17-86d9-056741ff0cc2', // 7 Dec: dark-kit retry
  'e7b90b4c-9081-44a6-85ce-b5942a260c26', // 7 Dec: dark-kit implementation
  '60365263-02ff-4a74-b12b-895d028f83d5', // 7 Dec: builder UI (draw-area, sections, dock, split, themes, demo)
  '9a2b2c33-f5c3-443b-a322-c433474c5747', // 7 Dec: attacks brief attempt
  '850bccaf-2edc-4b53-80e5-2ab153b92a82', // 7 Dec: annotated README figure
  '0573d1cb-f9e5-4b6d-9d44-c3dd72737850', // 7 Dec: annotated README figure Review 1 fixes
];

const exportMode = process.argv.includes('--export');
const outDir = path.join(config.root, exportMode ? 'sessions' : path.join('data', 'sessions-snapshot'));

// ---------- keys ----------
function secretValuesFromEnv(): string[] {
  const out: string[] = [];
  const envFile = path.join(config.root, '.env');
  if (fs.existsSync(envFile)) out.push(...secretValuesFromDotenv(fs.readFileSync(envFile, 'utf8')));
  const serverKey = path.join(config.root, 'data', 'server.key');
  if (fs.existsSync(serverKey)) {
    const k = fs.readFileSync(serverKey, 'utf8').trim();
    if (k.length >= 16) out.push(k);
  }
  return [...new Set(out)];
}

// ---------- find sessions ----------
function readHead(file: string, bytes: number): string {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } finally { fs.closeSync(fd); }
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

function claudeSessions(): { src: string; dest: string }[] {
  const out: { src: string; dest: string }[] = [];
  const homeProject = path.join(CLAUDE_PROJECTS, HOME.replace(/[/.]/g, '-'));
  const planning = path.join(homeProject, `${PLANNING_SESSION}.jsonl`);
  if (fs.existsSync(planning)) out.push({ src: planning, dest: `claude-code/${PLANNING_SESSION}.jsonl` });
  for (const f of walk(path.join(homeProject, PLANNING_SESSION, 'subagents')).filter((f) => f.endsWith('.jsonl'))) {
    out.push({ src: f, dest: `claude-code/${PLANNING_SESSION}-subagents/${path.basename(f)}` });
  }
  const repoProject = path.join(CLAUDE_PROJECTS, REPO_DIR_KEY);
  for (const f of walk(repoProject).filter((f) => f.endsWith('.jsonl'))) {
    out.push({ src: f, dest: `claude-code/${path.relative(repoProject, f)}` });
  }
  return out;
}

function codexSessions(): { src: string; dest: string }[] {
  return walk(CODEX_SESSIONS)
    .filter((f) => /rollout-.*\.jsonl$/.test(f))
    .filter((f) => {
      if (EXTRA_CODEX_FILES.has(path.basename(f))) return true;
      const head = readHead(f, 6000);
      const cwd = head.match(/"cwd":"([^"]+)"/)?.[1] ?? '';
      return cwd.includes(PLANNING_SESSION) || cwd.startsWith(config.root);
    })
    .map((f) => ({ src: f, dest: `codex/${path.basename(f)}` }));
}

function antigravityJsonlSessions(): { src: string; dest: string }[] {
  const out: { src: string; dest: string }[] = [];
  for (const id of AGY_IDS) {
    const full = path.join(AGY_CLI, 'brain', id, '.system_generated', 'logs', 'transcript_full.jsonl');
    const compact = path.join(AGY_CLI, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl');
    const src = fs.existsSync(full) ? full : compact;
    if (fs.existsSync(src)) out.push({ src, dest: `antigravity/${id}.jsonl` });
  }
  return out;
}

/** Write a redacted JSONL file; if it exceeds GitHub's 100 MiB cap, split verbatim on line boundaries.
 *  If an existing part-1 file is already an exact prefix, keep it byte-identical and put only the continuation in .part2.jsonl. */
function writeJsonlWithSplit(destRel: string, text: string): string[] {
  const target = path.join(outDir, destRel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const totalBytes = Buffer.byteLength(text, 'utf8');
  if (totalBytes <= MAX_SINGLE_FILE_BYTES) {
    fs.writeFileSync(target, text);
    return [destRel];
  }
  const base = destRel.replace(/\.jsonl$/, '');
  const written: string[] = [];
  let rest = text;
  let partNum = 1;
  if (fs.existsSync(target)) {
    const existing = fs.readFileSync(target, 'utf8');
    if (existing.length > 0 && Buffer.byteLength(existing, 'utf8') <= MAX_SINGLE_FILE_BYTES && text.startsWith(existing)) {
      written.push(destRel);
      rest = text.slice(existing.length);
      partNum = 2;
    }
  }
  const lines = rest.split(/(?<=\n)/);
  let buf = '';
  let bufBytes = 0;
  const flush = () => {
    if (!buf) return;
    const rel = partNum === 1 ? destRel : `${base}.part${partNum}.jsonl`;
    fs.writeFileSync(path.join(outDir, rel), buf);
    written.push(rel);
    partNum++;
    buf = '';
    bufBytes = 0;
  };
  for (const line of lines) {
    const lb = Buffer.byteLength(line, 'utf8');
    if (bufBytes + lb > MAX_SINGLE_FILE_BYTES && buf) flush();
    buf += line;
    bufBytes += lb;
  }
  flush();
  return written;
}

// ---------- copy ----------
const exact = secretValuesFromEnv();
const jsonlFiles = [...claudeSessions(), ...codexSessions(), ...antigravityJsonlSessions()];
const manifestFiles: string[] = [];
let total = 0, redactedFiles = 0;

for (const { src, dest } of jsonlFiles) {
  const { text, hits } = redact(fs.readFileSync(src, 'utf8'), exact);
  const written = writeJsonlWithSplit(dest, text);
  manifestFiles.push(...written);
  total += Buffer.byteLength(text, 'utf8');
  if (hits) { redactedFiles++; console.log(`  redacted ${hits} key(s) in ${dest}`); }
}

// Copy Antigravity CLI raw conversation SQLite .db files using safe read-only SQLite .backup (merges WAL cleanly)
let dbCount = 0;
for (const id of AGY_IDS) {
  const srcDb = path.join(AGY_CLI, 'conversations', `${id}.db`);
  if (!fs.existsSync(srcDb)) continue;
  const rel = `antigravity/conversations/${id}.db`;
  const dstDb = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(dstDb), { recursive: true });
  if (fs.existsSync(dstDb)) fs.unlinkSync(dstDb);
  if (fs.existsSync(`${srcDb}-wal`)) {
    execFileSync('sqlite3', [`file:${srcDb}?mode=ro`, `.backup ${dstDb}`], { stdio: 'pipe' });
  } else {
    fs.copyFileSync(srcDb, dstDb);
  }
  const sz = fs.statSync(dstDb).size;
  if (sz > MAX_SINGLE_FILE_BYTES) {
    fs.unlinkSync(dstDb);
    throw new Error(`Antigravity DB ${rel} exceeds ${MAX_SINGLE_FILE_BYTES} bytes (${sz})`);
  }
  // Verify zero secret values appear inside the binary SQLite file
  const rawLatin1 = fs.readFileSync(dstDb).toString('latin1');
  const { hits } = redact(rawLatin1, exact);
  if (hits > 0) {
    fs.unlinkSync(dstDb);
    throw new Error(`Refusing to export ${rel}: detected ${hits} unredacted secret pattern(s)`);
  }
  manifestFiles.push(rel);
  total += sz;
  dbCount++;
}

fs.writeFileSync(path.join(outDir, 'MANIFEST.json'), JSON.stringify({
  createdAt: new Date().toISOString(),
  note: 'Complete, unedited coding-agent sessions for Amphion; only API keys/tokens replaced with [REDACTED-KEY].',
  details: {
    claudeCodeSplit: 'claude-code/332eb488-cb53-4b1c-91c2-68ef685f6adc.jsonl + .part2.jsonl is one verbatim line-aligned split of the 129 MB session (cat both parts to reproduce the exact full file) to stay under GitHub’s 100 MB per-file limit.',
    antigravityFormat: 'Antigravity was used via antigravity-cli (~/.gemini/antigravity-cli/), not the desktop app (~/.gemini/antigravity/conversations/ only contains unrelated conversations from Nov 8). Each Harmony/Amphion session is included both as its full unedited JSONL transcript (antigravity/<id>.jsonl) and its raw SQLite conversation database (antigravity/conversations/<id>.db).',
    keySessions: {
      dec5CodexHandoffToClaude: [
        'codex/rollout-2026-12-05T17-53-28-01a24628-cafd-7122-b27d-fa068bd1fd61.jsonl',
        'codex/rollout-2026-12-05T17-56-48-01a2462b-d959-7c33-9558-39b9601cc624.jsonl',
        'codex/rollout-2026-12-05T17-56-57-01a2462b-fae9-7650-98e8-208f2324df40.jsonl',
        'codex/rollout-2026-12-05T17-57-04-01a2462c-16d9-7f71-9fac-de999ddf0b11.jsonl',
        'codex/rollout-2026-12-05T17-59-45-01a2462e-8bef-7df3-8fce-82fbfc4692fd.jsonl',
      ],
      dec6CodexStep4aAndAntigravityHandoff: 'codex/rollout-2026-12-06T19-23-35-01a24ba1-aaa6-7b83-bba8-d7eee7d99377.jsonl',
      dec6ReadmeAndAmphionHandoffCommits: [
        'codex/rollout-2026-12-06T23-17-08-01a24c77-7c37-70e2-ae5d-f15ea08993d5.jsonl',
        'codex/rollout-2026-12-06T23-19-43-01a24c79-d73b-7b12-933d-703983ca0c32.jsonl',
      ],
    },
  },
  files: [...new Set(manifestFiles)].sort(),
}, null, 2));

console.log(`${manifestFiles.length} session files (${dbCount} Antigravity DBs) → ${path.relative(config.root, outDir)}/ (${(total / 1e6).toFixed(1)} MB; keys removed in ${redactedFiles} file(s))`);
