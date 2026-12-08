// Maps generated app source lines back to the pieces they belong to, so hovering
// a piece in the live app highlights its code and hovering code highlights the piece.

export interface CodeLine {
  num: number;
  text: string;
  pieceId?: string;
  section?: 'piece' | 'layout' | 'custom';
}

export interface PieceCodeRange {
  id: string;
  label: string;
  startLine: number;
  endLine: number;
}

export interface SourcePieceMap {
  lines: CodeLine[];
  pieces: PieceCodeRange[];
}

const STRING_FIELD = (key: string) => new RegExp(`^\\s*"${key}"\\s*:\\s*"([^"]+)"`);
const ID_RE = STRING_FIELD('id');
const TITLE_RE = STRING_FIELD('title');
const KIND_RE = STRING_FIELD('kind');
const CUSTOM_REF_RE = STRING_FIELD('custom');
const PLACED_KEY_RE = /^      "([a-z][a-z0-9_]*)"\s*:\s*\{$/;
const CUSTOM_KEY_RE = /^  ([a-zA-Z0-9_]+)\s*:\s*\(\(\)\s*=>\s*\{$/;

function labelFor(id: string, title?: string, kind?: string): string {
  if (title) return title;
  if (kind && id === kind) return kind[0].toUpperCase() + kind.slice(1);
  return id.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
}

/** Parse deterministic output of generateSource(spec) and tag piece, layout and custom ranges. */
export function mapSourcePieces(source: string): SourcePieceMap {
  const raw = source.split('\n');
  const lines: CodeLine[] = raw.map((text, idx) => ({ num: idx + 1, text }));
  const pieces: PieceCodeRange[] = [];
  const customToPiece = new Map<string, string>();
  const pieceIds = new Set<string>();

  // 1. Scan SPEC.pieces array (4-space indented objects inside 2-space "pieces": [ ... ])
  let inPieces = false;
  let objStart = -1;
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (!inPieces) {
      if (line === '  "pieces": [') inPieces = true;
      continue;
    }
    if (line === '  ],' || line === '  ]') {
      inPieces = false;
      continue;
    }
    if (objStart === -1) {
      if (line === '    {') objStart = i;
      continue;
    }
    if (line === '    },' || line === '    }') {
      let id: string | undefined;
      let title: string | undefined;
      let kind: string | undefined;
      let customRef: string | undefined;
      for (let j = objStart; j <= i; j++) {
        const t = raw[j];
        // Only match top-level fields of the piece object (6-space indent)
        if (!t.startsWith('      "') || t.startsWith('       ')) continue;
        if (!id) { const m = ID_RE.exec(t); if (m) id = m[1]; }
        if (!title) { const m = TITLE_RE.exec(t); if (m) title = m[1]; }
        if (!kind) { const m = KIND_RE.exec(t); if (m) kind = m[1]; }
        if (!customRef) { const m = CUSTOM_REF_RE.exec(t); if (m) customRef = m[1]; }
      }
      if (id) {
        pieceIds.add(id);
        if (customRef) customToPiece.set(customRef, id);
        pieces.push({ id, label: labelFor(id, title, kind), startLine: objStart + 1, endLine: i + 1 });
        for (let j = objStart; j <= i; j++) {
          lines[j].pieceId = id;
          lines[j].section = 'piece';
        }
      }
      objStart = -1;
    }
  }

  // 2. Scan SPEC.layout.placed map (6-space indented keys inside 4-space "placed": { ... })
  let inPlaced = false;
  let placedId: string | undefined;
  let placedStart = -1;
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (!inPlaced) {
      if (line === '    "placed": {') inPlaced = true;
      continue;
    }
    if (line === '    },' || line === '    }') {
      inPlaced = false;
      continue;
    }
    if (!placedId) {
      const m = PLACED_KEY_RE.exec(line);
      if (m && pieceIds.has(m[1])) {
        placedId = m[1];
        placedStart = i;
      }
      continue;
    }
    if (line === '      },' || line === '      }') {
      for (let j = placedStart; j <= i; j++) {
        lines[j].pieceId = placedId;
        lines[j].section = 'layout';
      }
      placedId = undefined;
      placedStart = -1;
    }
  }

  // 3. Scan const CUSTOM = { ... }; entries (2-space indented)
  let inCustom = false;
  let customPieceId: string | undefined;
  let customStart = -1;
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (!inCustom) {
      if (line.startsWith('const CUSTOM:') && line.endsWith('{')) inCustom = true;
      continue;
    }
    if (line === '};') {
      inCustom = false;
      continue;
    }
    if (!customPieceId) {
      const m = CUSTOM_KEY_RE.exec(line);
      if (m) {
        const key = m[1];
        const mapped = customToPiece.get(key) ?? (pieceIds.has(key) ? key : undefined);
        if (mapped) {
          customPieceId = mapped;
          customStart = i;
        }
      }
      continue;
    }
    if (line === '  })(),') {
      for (let j = customStart; j <= i; j++) {
        lines[j].pieceId = customPieceId;
        lines[j].section = 'custom';
      }
      customPieceId = undefined;
      customStart = -1;
    }
  }

  return { lines, pieces };
}

const ESC_HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ESC_HTML[c]);

const TOKEN_RE = /(\/\/.*$)|("(?:\\.|[^"\\])*"\s*:)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(import|from|const|let|var|return|function|export|default|if|else|for|of|in|while|switch|case|break|new|typeof|try|catch|throw|async|await|true|false|null|undefined)\b|\b(-?\d+(?:\.\d+)?)\b/g;

/** Lightweight zero-dependency syntax highlighting for one line of generated TSX/JSON. */
export function highlightCodeLine(line: string): string {
  if (!line) return ' ';
  let out = '';
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(line)) !== null) {
    if (m.index > last) out += escHtml(line.slice(last, m.index));
    const [full, cmt, key, str, kw, num] = m;
    if (cmt) out += `<span class="tok-cmt">${escHtml(cmt)}</span>`;
    else if (key) {
      const colonIdx = key.lastIndexOf(':');
      out += `<span class="tok-key">${escHtml(key.slice(0, colonIdx))}</span>${escHtml(key.slice(colonIdx))}`;
    } else if (str) out += `<span class="tok-str">${escHtml(str)}</span>`;
    else if (kw) out += `<span class="tok-kw">${escHtml(kw)}</span>`;
    else if (num) out += `<span class="tok-num">${escHtml(num)}</span>`;
    else out += escHtml(full);
    last = m.index + full.length;
  }
  if (last < line.length) out += escHtml(line.slice(last));
  return out || ' ';
}
