import { describe, expect, it } from 'vitest';
import { capabilitiesFor } from '../server/harness/assemble.js';
import { AppSpecSchema, crossCheck } from '../shared/app-spec.js';

const base = { schema: 1, title: 'Alerts', capabilities: { collections: [], queries: [], actions: [], connections: [], files: false }, collections: [], logic: [{ id: 'over_50', body: 'return true;', returns: 'boolean' }] };
describe('connections inside generated apps', () => {
  it('derives sites and connections only from what pieces use (never from the model)', () => {
    const pieces: any = [
      { id: 'payers', kind: 'table', size: 'full', title: 'Payers', source: { site: 'api.payers.example.com', path: '/v1/list', name: 'payers' }, columns: [{ field: 'name' }] },
      { id: 'alert', kind: 'button', size: 'small', title: 'Alert ops', label: 'Alert ops', send: { connection: 'ops_alerts', fields: [], message: 'Queue over 50' }, enabledWhen: 'over_50' },
    ];
    const caps = capabilitiesFor([], pieces);
    expect(caps.sites).toEqual(['api.payers.example.com']);
    expect(caps.connections).toEqual(['ops_alerts']);
    expect(caps.actions).toEqual([]);
  });
  it('a button needs its condition to exist; an action must set something or send', () => {
    const bad = AppSpecSchema.parse({ ...base, pieces: [
      { id: 'alert', kind: 'button', size: 'small', title: 'Alert', label: 'Alert', send: { connection: 'ops_alerts' }, enabledWhen: 'missing_logic' },
      { id: 'q', kind: 'queue', size: 'full', title: 'Q', source: { collection: 'items' }, titleField: 'name', actions: [{ label: 'Nothing' }], detail: [{ fields: ['name'] }] },
    ], collections: [{ id: 'items', label: 'Items', fields: [{ id: 'name', label: 'Name', type: 'text' }] }], capabilities: { ...base.capabilities, collections: ['items'] } });
    const problems = crossCheck(bad).join(' | ');
    expect(problems).toMatch(/no logic "missing_logic"/);
    expect(problems).toMatch(/must set fields or send/);
  });
  it('a site source cannot pose as a collection', () => {
    const spec = AppSpecSchema.parse({ ...base, collections: [{ id: 'items', label: 'Items', fields: [{ id: 'name', label: 'Name', type: 'text' }] }], capabilities: { ...base.capabilities, collections: ['items'] },
      pieces: [{ id: 't', kind: 'table', size: 'full', title: 'T', source: { site: 'api.example.com', path: '/x', name: 'items' }, columns: [{ field: 'name' }] }] });
    expect(crossCheck(spec).join(' ')).toMatch(/clashes with a collection/);
  });
  it('derives known company queries referenced in logic bodies while ignoring unknown names', () => {
    const caps = capabilitiesFor([], [], [
      { body: 'return ctx.rows.faxes_received_today.length + ctx.rows["autonomy_rate_by_customer_week"].length + ctx.rows.not_a_real_query.length;' },
    ]);
    expect(caps.queries).toEqual(['faxes_received_today', 'autonomy_rate_by_customer_week']);
  });
});
