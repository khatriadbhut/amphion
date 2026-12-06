// Compiling apps (server side, esbuild). Two outputs:
//   • the shared in-frame runtime (React + kit + icons), built once, served at /runtime/kit.js + /runtime/kit.css
//   • each app version's bundle: its own code only, with React/kit/icons taken from the runtime as globals
// Only allow-listed imports are accepted; anything else fails the compile with a plain message.

import fs from 'node:fs';
import path from 'node:path';
import { build, buildSync, type Plugin } from 'esbuild';
import { config } from '../config.js';

const runtimeDir = path.join(config.root, 'runtime');

/** Imports an app may use, and the runtime global each one maps to. */
export const ALLOWED_IMPORTS: Record<string, string> = {
  react: 'window.Amphion.React',
  'react/jsx-runtime': 'window.Amphion.jsxRuntime',
  'react-dom/client': 'window.Amphion.ReactDOMClient',
  '@amphion/kit': 'window.Amphion.kit',
  '@amphion/icons': 'window.Amphion.icons',
};

export class CompileError extends Error {}

const globalsPlugin: Plugin = {
  name: 'amphion-globals',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => {
      if (args.kind === 'entry-point') return undefined;
      if (args.path in ALLOWED_IMPORTS) return { path: args.path, namespace: 'amphion-global' };
      return { errors: [{ text: `"${args.path}" isn't available in apps. Use the kit (@amphion/kit) and its icons (@amphion/icons).` }] };
    });
    b.onLoad({ filter: /.*/, namespace: 'amphion-global' }, (args) => ({ contents: `module.exports = ${ALLOWED_IMPORTS[args.path]};`, loader: 'js' }));
  },
};

/**
 * Compile one app version's React source. The source's default export is the app component;
 * we add the mount and the "ready" signal (sent after the first paint).
 */
export async function compileApp(source: string): Promise<string> {
  const entry = `
import * as __M from './app.tsx';
import { createRoot } from 'react-dom/client';
import { jsx } from 'react/jsx-runtime';
const App = __M.default;
createRoot(document.getElementById('root')).render(jsx(App, {}));
requestAnimationFrame(() => requestAnimationFrame(() => !document.getElementById('root').dataset.specManaged && window.app && window.app.ready()));
`;
  try {
    const out = await build({
      stdin: { contents: entry, resolveDir: '/', sourcefile: 'mount.tsx', loader: 'tsx' },
      bundle: true, write: false, format: 'iife', target: 'es2020', jsx: 'automatic', minify: false, legalComments: 'none', logLevel: 'silent',
      plugins: [
        { name: 'app-source', setup(b) {
          b.onResolve({ filter: /^\.\/app\.tsx$/ }, () => ({ path: 'app.tsx', namespace: 'app-source' }));
          b.onLoad({ filter: /.*/, namespace: 'app-source' }, () => ({ contents: source, loader: 'tsx', resolveDir: '/' }));
        } },
        globalsPlugin,
      ],
    });
    return out.outputFiles[0].text;
  } catch (e: any) {
    const first = e?.errors?.[0];
    throw new CompileError(first ? `${first.text}${first.location ? ` (line ${first.location.line})` : ''}` : String(e?.message ?? e));
  }
}

let runtime: { js: string; css: string } | undefined;
/** The shared runtime, built once per server start (production React). */
export function kitRuntime(): { js: string; css: string } {
  if (!runtime) {
    ensureFonts();
    const js = buildSync({
      entryPoints: [path.join(runtimeDir, 'kit-runtime.tsx')], bundle: true, format: 'iife', target: 'es2020', jsx: 'automatic',
      minify: true, write: false, legalComments: 'none', define: { 'process.env.NODE_ENV': '"production"' },
    }).outputFiles[0].text;
    const css = fs.readFileSync(path.join(runtimeDir, 'kit', 'kit.css'), 'utf8');
    runtime = { js, css };
  }
  return runtime;
}

/** Copy the self-hosted, OFL-licensed fonts into /assets/fonts once. */
function ensureFonts() {
  const dir = path.join(runtimeDir, 'assets', 'fonts');
  fs.mkdirSync(dir, { recursive: true });
  const pairs: [string, string][] = [
    ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter-latin-wght-normal.woff2'],
    ['@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2', 'geist-mono-latin-wght-normal.woff2'],
    ['@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', 'geist-latin-wght-normal.woff2'],
  ];
  for (const [from, to] of pairs) {
    const dest = path.join(dir, to);
    if (!fs.existsSync(dest)) fs.copyFileSync(path.join(config.root, 'node_modules', from), dest);
  }
}
