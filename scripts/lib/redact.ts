// Removes API keys and tokens from session transcripts and changes nothing else.

export const REDACTED = '[REDACTED-KEY]';

// A key must start at a boundary: not glued to letters/digits/_/- (so "patientdesk-ai…" and encoded
// blobs don't match), but it may follow "=", quotes, spaces, slashes, colons ("KEY=AIza…", "?key=AIza…").
const B = '(?<![A-Za-z0-9_-])';
const E = '(?![A-Za-z0-9_-])';
export const KEY_PATTERNS: RegExp[] = [
  new RegExp(`${B}AIza[0-9A-Za-z_-]{35}${E}`, 'g'),        // Google API keys
  new RegExp(`${B}sk-ant-[A-Za-z0-9_-]{20,}`, 'g'),        // Anthropic
  new RegExp(`${B}sk-(?:proj-)?[A-Za-z0-9_-]{32,}`, 'g'),  // OpenAI-style
  new RegExp(`${B}gh[pousr]_[A-Za-z0-9]{36,}${E}`, 'g'),   // GitHub tokens
  new RegExp(`${B}github_pat_[A-Za-z0-9_]{60,}`, 'g'),
  new RegExp(`${B}xox[abpr]-[A-Za-z0-9-]{20,}`, 'g'),      // Slack
];

/** Values of KEY/TOKEN/SECRET/PASSWORD variables in a .env file (quotes and inline comments handled). */
export function secretValuesFromDotenv(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD)[A-Za-z0-9_]*)\s*=\s*(.*)$/i);
    if (!m) continue;
    let v = m[2].trim();
    const q = v[0];
    if (q === '"' || q === "'") {
      const end = v.indexOf(q, 1);
      v = end > 0 ? v.slice(1, end) : v.slice(1);
    } else {
      // unquoted: tools disagree on whether "#" starts a comment, so remove both readings
      const full = v.replace(/\s+#.*$/, '').trim();
      const beforeHash = full.split('#')[0].trim();
      for (const x of new Set([full, beforeHash])) if (x.length >= 12) out.push(x);
      continue;
    }
    if (v.length >= 12) out.push(v);
  }
  return out;
}

/** Escaped forms a value can take inside JSON transcripts. */
function variants(v: string): string[] {
  const jsonEscaped = JSON.stringify(v).slice(1, -1);
  return [...new Set([v, jsonEscaped, encodeURIComponent(v)])];
}

export function redact(text: string, exactSecrets: string[] = []): { text: string; hits: number } {
  let hits = 0;
  for (const secret of exactSecrets) {
    for (const v of variants(secret)) {
      if (!v) continue;
      const parts = text.split(v);
      hits += parts.length - 1;
      text = parts.join(REDACTED);
    }
  }
  for (const re of KEY_PATTERNS) text = text.replace(re, () => { hits++; return REDACTED; });
  return { text, hits };
}
