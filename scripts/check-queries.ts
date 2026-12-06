// Run every named query and validate every returned value against its declared column type.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCompanyDbReadOnly, type DB } from '../server/db/index.js';
import { QUERIES, runQuery, type NamedQuery } from '../server/company/queries.js';
import { FieldType } from '../shared/app-spec.js';
import type { QueryColumn } from '../shared/query.js';

function fits(value: unknown, column: QueryColumn): boolean {
  if (value === null) return true; // SQL NULLs are shown as an empty value by the kit.
  switch (column.type) {
    case 'number': case 'money': return typeof value === 'number' && Number.isFinite(value);
    case 'percent': return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
    case 'boolean': return typeof value === 'boolean' || value === 0 || value === 1;
    case 'date':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    case 'datetime':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value.replace(/Z$/, value.includes('.') ? 'Z' : '.000Z');
    case 'select': return typeof value === 'string' && !!column.values?.includes(value);
    default: return typeof value === 'string';
  }
}

export function assertQueryRows(query: Pick<NamedQuery, 'name' | 'columns'>, rows: Record<string, unknown>[]) {
  const names = query.columns.map((c) => c.name);
  if (new Set(names).size !== names.length) throw new Error(`${query.name}: duplicate column names`);
  for (const c of query.columns) {
    if (!FieldType.options.includes(c.type)) throw new Error(`${query.name}.${c.name}: unknown type ${c.type}`);
    if (c.type === 'select' && (!c.values?.length || new Set(c.values).size !== c.values.length)) {
      throw new Error(`${query.name}.${c.name}: select needs distinct allowed values`);
    }
    if (c.tones && (c.type !== 'select' || Object.keys(c.tones).some((v) => !c.values?.includes(v))
      || c.values?.some((v) => !['done', 'waiting', 'blocked', 'info', 'neutral'].includes(c.tones![v])))) {
      throw new Error(`${query.name}.${c.name}: tones must cover the allowed select values`);
    }
  }
  for (const [i, row] of rows.entries()) {
    if (Object.keys(row).length !== names.length || names.some((n) => !Object.hasOwn(row, n))) {
      throw new Error(`${query.name} row ${i}: SQL columns do not match the catalogue`);
    }
    for (const c of query.columns) {
      if (!fits(row[c.name], c) || (row[c.name] !== null && c.values && !c.values.includes(String(row[c.name])))) {
        throw new Error(`${query.name}.${c.name} row ${i}: ${JSON.stringify(row[c.name])} does not fit ${c.type}`);
      }
    }
  }
}

/** Defaults plus each customer, including customers with no matches; never skip rows due to the UI limit. */
export function checkQueries(db: DB) {
  const customers = db.prepare('SELECT id FROM customers ORDER BY id').pluck().all() as string[];
  return QUERIES.map((q) => {
    const customerParam = q.params.find((p) => p.name === 'customer_id');
    const cases: Record<string, string | number>[] = customerParam
      ? [...(customerParam.optional ? [{}] : []), ...customers.map((customer_id) => ({ customer_id }))]
      : [{}];
    for (const p of q.params.filter((p) => p.type === 'number')) cases.push({ [p.name]: 0 }, { [p.name]: 3650 });
    const started = Date.now();
    let count = 0;
    for (const params of cases) {
      const result = runQuery(db, q.name, params, Infinity);
      assertQueryRows(q, result.rows);
      count += result.rows.length;
    }
    return { name: q.name, rows: count, cases: cases.length, ms: Date.now() - started };
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const db = openCompanyDbReadOnly();
  try {
    for (const q of checkQueries(db)) console.log(`${q.name.padEnd(32)} ${q.rows} rows checked (${q.cases} parameter sets)  ${q.ms} ms`);
  } finally { db.close(); }
}
