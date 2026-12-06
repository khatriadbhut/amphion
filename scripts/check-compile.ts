// Quick manual check of the compile step.
import { kitRuntime, compileApp } from '../server/apps/compile.js';
const t = Date.now(); const r = kitRuntime();
console.log('runtime js', (r.js.length / 1024).toFixed(0) + 'KB', 'css', (r.css.length / 1024).toFixed(0) + 'KB', Date.now() - t + 'ms');
const b = await compileApp("import { App, Piece } from '@amphion/kit'; export default function A(){ return <App title='Hi'><Piece title='x'>ok</Piece></App>; }");
console.log('app bundle', b.length, 'bytes');
try { await compileApp("import x from 'lodash'; export default ()=>x"); } catch (e: any) { console.log('rejected:', e.message); }
