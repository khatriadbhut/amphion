// Quick manual check: run every named query and print row counts and the first row.
import { openCompanyDbReadOnly } from '../server/db/index.js';
import { QUERIES, runQuery } from '../server/company/queries.js';
const db = openCompanyDbReadOnly();
for (const q of QUERIES) {
  const params = q.name === 'qbr_one_pager' ? { customer_id: 'cus_01' } : {};
  const t = Date.now();
  const { rows } = runQuery(db, q.name, params);
  console.log(`${q.name.padEnd(32)} ${String(rows.length).padStart(5)} rows  ${Date.now() - t} ms  ${JSON.stringify(rows[0] ?? {}).slice(0, 150)}`);
}
