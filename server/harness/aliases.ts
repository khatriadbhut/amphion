/** Reviewed exact-entry aliases. Never rewrite code, ids, queries, or building-block kinds. */
export interface AliasFix { where: string; before: string; after: string; rule: string }
const settingNames: Record<string, string> = { colums: 'columns' };
const enums: Record<string, Record<string, string>> = {
  size: { Large: 'large', Small: 'small', Medium: 'medium', Full: 'full' },
  icon: { 'bar-chart': 'barChart', 'line-chart': 'lineChart' },
  key: { R: 'r' },
};
export function applyAliases(input: unknown): { value: unknown; fixes: AliasFix[] } {
  const fixes: AliasFix[] = [];
  const walk = (v: unknown, path: string[], piece = false): unknown => {
    if (Array.isArray(v)) return v.map((x, i) => walk(x, [...path, String(i)], piece));
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = Object.create(null);
    const obj = v as Record<string, unknown>;
    const inPiece = piece || typeof obj.kind === 'string';
    for (const [key, original] of Object.entries(obj)) {
      const renamed = inPiece ? settingNames[key] ?? key : key;
      if (renamed !== key && renamed in obj) { out[key] = original; continue; }
      if (renamed !== key) fixes.push({ where: [...path, key].join('.'), before: key, after: renamed, rule: 'setting spelling' });
      const replacement = inPiece && typeof original === 'string' ? enums[key]?.[original] : undefined;
      if (replacement) fixes.push({ where: [...path, renamed].join('.'), before: original as string, after: replacement, rule: 'exact enum/icon alias' });
      // Free-form code, query params, and field/row maps must remain byte-for-byte intact.
      out[renamed] = ['params', 'set', 'custom', 'examples', 'ctx', 'expect'].includes(key) ? original
        : replacement ?? walk(original, [...path, renamed], inPiece);
    }
    return out;
  };
  return { value: walk(input, []), fixes };
}
