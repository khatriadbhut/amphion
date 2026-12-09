// Hard-rule checks (locked item 9): a small lint gate on the syntax tree for clear, early, actionable feedback.
// NOT the security wall — the sealed frame + bridge + server are. Code is turned into JS by esbuild, then walked.

import { transformSync } from 'esbuild';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import type { AppSpec } from '../../shared/app-spec.js';

export interface CheckIssue { where: string; rule: string; message: string; fix: string }

const NETWORK = new Set(['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']);
const STORAGE = new Set(['localStorage', 'sessionStorage', 'indexedDB']);
const ESCAPE = new Set(['parent', 'top', 'opener', 'frames']);
const GLOBALS = new Set(['window', 'document', 'globalThis', 'self']);
const PAINT = /^(?:background|fill|stroke|color|[a-z][a-z-]*-?color)$/i;
const KIT_PAINT = /^(?:var\(--[\w-]+\)|none|transparent|currentcolor|inherit|url\(#[\w-]+\))$/i;

function checkCode(code: string, where: string, kind: 'logic' | 'custom'): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const add = (rule: string, message: string, fix: string) => issues.push({ where, rule, message, fix });
  let js: string;
  try {
    const wrapped = kind === 'logic' ? `(ctx) => {\n${code}\n}` : `${code}\n;Piece;`;
    // verbatimModuleSyntax keeps every import as written (TS otherwise drops unused ones before we can see them)
    js = transformSync(wrapped, { loader: 'tsx', jsx: 'automatic', format: 'esm', target: 'es2022', tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } } }).code;
  } catch (e: any) {
    add('syntax', `The code doesn't parse: ${e?.errors?.[0]?.text ?? e.message}`, 'Fix the syntax error.');
    return issues;
  }
  let ast: acorn.Node;
  try { ast = acorn.parse(js, { ecmaVersion: 'latest', sourceType: 'module' }); }
  catch (e: any) { add('syntax', `The code doesn't parse: ${e.message}`, 'Fix the syntax error.'); return issues; }

  walk.full(ast, (node: any) => {
    switch (node.type) {
      case 'ImportDeclaration':
        if (!(kind === 'custom' && /react\/jsx-runtime/.test(node.source.value))) add('no-imports', `"${node.source.value}" is imported.`, 'Use the kit through K.* and the React hooks already available; no imports.');
        break;
      case 'ImportExpression': add('no-dynamic-import', 'Dynamic import() is used.', 'Remove it.'); break;
      case 'Identifier':
        if (STORAGE.has(node.name)) add('no-browser-storage', `${node.name} is used.`, 'Save data with app.save / app.list.');
        if (NETWORK.has(node.name)) add('no-direct-network', `${node.name} is used.`, 'Reach data through app.query / app.fetch.');
        if (node.name === 'eval') add('no-eval', 'eval is used.', 'Write the logic directly.');
        if (node.name === 'Reflect') add('no-reflect', 'Reflect is used.', 'Use plain property access.');
        if (node.name === 'globalThis') add('no-globals', 'globalThis is used.', 'Use ctx and the kit instead of globals.');
        if (node.name === 'location') add('no-navigation', 'location is used.', 'Open links with app.open(url).');
        break;
      case 'NewExpression':
        if (node.callee.type === 'Identifier' && node.callee.name === 'Function') add('no-eval', 'new Function is used.', 'Write the logic directly.');
        break;
      case 'MemberExpression': {
        const obj = node.object.type === 'Identifier' ? node.object.name : '';
        const prop = !node.computed && node.property.type === 'Identifier' ? node.property.name : '';
        if (GLOBALS.has(obj) && node.computed) add('no-globals', `Computed access on ${obj}[…].`, 'Use plain, named access.');
        if (GLOBALS.has(obj) && ESCAPE.has(prop)) add('no-frame-escape', `${obj}.${prop} is used.`, 'Apps can’t reach other windows; use the app.* building blocks.');
        if (GLOBALS.has(obj) && (prop === 'location' || prop === 'open')) add('no-navigation', `${obj}.${prop} is used.`, 'Open links with app.open(url).');
        if (obj === 'document' && (prop === 'write' || prop === 'cookie')) add('no-document-write', `document.${prop} is used.`, 'Render with the kit.');
        if (obj === 'navigator' && prop === 'sendBeacon') add('no-direct-network', 'navigator.sendBeacon is used.', 'Use app.send.');
        break;
      }
      case 'Property': {
        if (!node.computed && node.key.type === 'Identifier' && node.key.name === 'dangerouslySetInnerHTML') add('no-raw-html', 'dangerouslySetInnerHTML is used.', 'Render text with the kit.');
        const name = node.key.name ?? node.key.value;
        const value = node.value.type === 'TemplateLiteral' && !node.value.expressions.length
          ? node.value.quasis[0].value.cooked : node.value.value;
        if (kind === 'custom' && PAINT.test(name) && typeof value === 'string' && !KIT_PAINT.test(value.trim())) {
          add('kit-colours', `"${name}" uses a literal colour.`, 'Use a kit colour variable such as var(--s-done) or var(--chart-series-1).');
        }
        break;
      }
    }
  });
  if (kind === 'logic' && !/\breturn\b/.test(code)) add('logic-returns', 'The logic never returns a value.', 'End the function with `return …`.');
  // one message per rule per place keeps repair prompts short
  return issues.filter((x, i) => issues.findIndex((y) => y.rule === x.rule && y.where === x.where) === i);
}

/** Every hard rule over all of an app's code. Empty = pass. */
export function checkSpecCode(spec: AppSpec): CheckIssue[] {
  return [
    ...spec.logic.flatMap((l) => checkCode(l.body, `logic "${l.id}"`, 'logic')),
    ...Object.entries(spec.custom).flatMap(([id, code]) => checkCode(code, `custom piece "${id}"`, 'custom')),
  ];
}
