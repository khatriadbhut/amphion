// Copies every coding-agent session of this project, unedited except for removed keys.
//   npm run sessions:snapshot            → data/sessions-snapshot/   (ignored by git; a safety copy)
//   npm run sessions:snapshot -- --export → sessions/                (the hand-in folder)
//
// Included:
//   • Claude Code: the planning session (started in the home folder) + its subagents, and any session started in this repo
//   • Codex: every session whose working folder was that session's scratchpad or this repo (Astra/Sol reviews, research, tests)
// Only API keys and tokens are replaced (with [REDACTED-KEY]); nothing else is changed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../server/config.js';
import { redact, secretValuesFromDotenv } from './lib/redact.js';

const HOME = os.homedir();
const PLANNING_SESSION = '332eb488-cb53-4b1c-91c2-68ef685f6adc';
const CLAUDE_PROJECTS = path.join(HOME, '.claude', 'projects');
const CODEX_SESSIONS = path.join(HOME, '.codex', 'sessions');
const REPO_DIR_KEY = config.root.replace(/[/.]/g, '-'); // how Claude Code names a project's session folder

const exportMode = process.argv.includes('--export');
const outDir = path.join(config.root, exportMode ? 'sessions' : path.join('data', 'sessions-snapshot'));

// ---------- keys ----------
function secretValuesFromEnv(): string[] {
  const envFile = path.join(config.root, '.env');
  return fs.existsSync(envFile) ? secretValuesFromDotenv(fs.readFileSync(envFile, 'utf8')) : [];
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
      const head = readHead(f, 6000);
      const cwd = head.match(/"cwd":"([^"]+)"/)?.[1] ?? '';
      return cwd.includes(PLANNING_SESSION) || cwd.startsWith(config.root);
    })
    .map((f) => ({ src: f, dest: `codex/${path.basename(f)}` }));
}

// ---------- copy ----------
const exact = secretValuesFromEnv();
const files = [...claudeSessions(), ...codexSessions()];
let total = 0, redactedFiles = 0;
for (const { src, dest } of files) {
  const target = path.join(outDir, dest);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const { text, hits } = redact(fs.readFileSync(src, 'utf8'), exact);
  fs.writeFileSync(target, text);
  total += text.length;
  if (hits) { redactedFiles++; console.log(`  redacted ${hits} key(s) in ${dest}`); }
}
fs.writeFileSync(path.join(outDir, 'MANIFEST.json'), JSON.stringify({
  createdAt: new Date().toISOString(),
  note: 'Unedited coding-agent sessions; only API keys/tokens replaced with [REDACTED-KEY].',
  files: files.map((f) => f.dest).sort(),
}, null, 2));
console.log(`${files.length} session files → ${path.relative(config.root, outDir)}/ (${(total / 1e6).toFixed(1)} MB; keys removed in ${redactedFiles} file(s))`);
