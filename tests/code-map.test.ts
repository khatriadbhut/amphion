import { describe, it, expect } from 'vitest';
import { highlightCodeLine, mapSourcePieces } from '../client/builder/code-map.js';
import { generateSource } from '../server/apps/generator.js';
import { HARNESS_EXAMPLES } from '../shared/examples.js';

describe('code-map piece linking', () => {
  it('maps every piece block and its layout placement in generated source', () => {
    for (const ex of HARNESS_EXAMPLES) {
      const src = generateSource(ex.answer);
      const map = mapSourcePieces(src);

      expect(map.pieces.map((p) => p.id)).toEqual(ex.answer.pieces.map((p) => p.id));
      for (const p of map.pieces) {
        expect(p.startLine).toBeGreaterThan(0);
        expect(p.endLine).toBeGreaterThan(p.startLine);
        const tagged = map.lines.filter((l) => l.pieceId === p.id && l.section === 'piece');
        expect(tagged.length).toBe(p.endLine - p.startLine + 1);
        expect(tagged.some((l) => l.text.includes(`"id": "${p.id}"`))).toBe(true);
        const layoutTagged = map.lines.filter((l) => l.pieceId === p.id && l.section === 'layout');
        expect(layoutTagged.length).toBeGreaterThan(0);
      }
    }
  });

  it('links custom piece implementations in CUSTOM back to their owning piece', () => {
    const src = [
      'const SPEC = {',
      '  "pieces": [',
      '    {',
      '      "id": "gauge",',
      '      "kind": "custom",',
      '      "title": "Coverage gauge",',
      '      "custom": "gauge_widget"',
      '    }',
      '  ]',
      '} as const;',
      'const CUSTOM: Record<string, any> = {',
      '  gauge_widget: (() => {',
      '    function Piece() { return null; }',
      '    return Piece;',
      '  })(),',
      '};',
    ].join('\n');

    const map = mapSourcePieces(src);
    expect(map.pieces).toEqual([{ id: 'gauge', label: 'Coverage gauge', startLine: 3, endLine: 8 }]);
    const customLines = map.lines.filter((l) => l.section === 'custom');
    expect(customLines.length).toBe(4);
    expect(customLines.every((l) => l.pieceId === 'gauge')).toBe(true);
  });

  it('syntax-highlights comments, keys, strings, keywords, and numbers while escaping HTML', () => {
    expect(highlightCodeLine('  // <script>alert(1)</script>')).toContain('<span class="tok-cmt">// &lt;script&gt;alert(1)&lt;/script&gt;</span>');
    const jsonLine = highlightCodeLine('  "count": 42,');
    expect(jsonLine).toContain('<span class="tok-key">&quot;count&quot;</span>:');
    expect(jsonLine).toContain('<span class="tok-num">42</span>');
    const jsLine = highlightCodeLine('const ok = true; // done');
    expect(jsLine).toContain('<span class="tok-kw">const</span>');
    expect(jsLine).toContain('<span class="tok-kw">true</span>');
    expect(jsLine).toContain('<span class="tok-cmt">// done</span>');
  });
});
