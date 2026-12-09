import { readFileSync } from 'node:fs';
import { parseSpec } from '../../server/apps/generator.js';

const statuses = ['Done', 'Waiting', 'Blocked'];
export const referralRows = Array.from({ length: 15 }, (_, i) => ({
  id: `referral_${i + 1}`, reason: `Review reason ${i + 1}`, status: statuses[i % statuses.length],
}));

export const referralAnalysis = parseSpec({
  schema: 1, title: 'Referral analysis', capabilities: { collections: ['referrals'] },
  collections: [{ id: 'referrals', label: 'Referrals', fields: [
    { id: 'reason', label: 'Reason', type: 'text' },
    { id: 'status', label: 'Status', type: 'select', options: statuses, tones: { Done: 'done', Waiting: 'waiting', Blocked: 'blocked' } },
  ] }],
  pieces: [
    { id: 'summary', kind: 'stats', size: 'full', items: [{ label: 'Referrals', logic: 'count' }] },
    { id: 'by_reason', kind: 'list', size: 'small', title: 'Reasons', source: { collection: 'referrals' }, titleField: 'reason', pillField: 'status' },
    { id: 'reason_chart', kind: 'chart', chart: 'bar', size: 'medium', title: 'Referrals by reason', logic: 'reasons' },
    { id: 'referrals', kind: 'table', size: 'large', title: 'Referrals', source: { collection: 'referrals' }, columns: [{ field: 'reason' }, { field: 'status' }] },
  ],
  logic: [
    { id: 'count', returns: 'number', body: 'return ctx.rows.referrals.length;' },
    { id: 'reasons', returns: 'list', body: 'return ctx.rows.referrals.slice(0, 4).map(row => ({ x: row.reason, y: 1 }));' },
  ],
  layout: {
    order: ['summary', 'by_reason', 'reason_chart', 'referrals'],
    placed: {
      summary: { id: 'summary', x: 0, y: 0, w: 48, h: 4, pinned: true },
      by_reason: { id: 'by_reason', x: 24, y: 4, w: 24, h: 8, pinned: true },
      reason_chart: { id: 'reason_chart', x: 24, y: 12, w: 24, h: 10, pinned: true },
      referrals: { id: 'referrals', x: 0, y: 4, w: 24, h: 16, pinned: true },
    },
    aiPlaced: ['reason_chart'],
  },
});

export const statusDonut = parseSpec({
  ...referralAnalysis,
  pieces: referralAnalysis.pieces.map(p => p.id === 'reason_chart'
    ? { id: p.id, kind: 'custom', size: 'medium', title: 'Referrals by status', purpose: 'A donut of referral counts by status' } : p),
  custom: {
    reason_chart: readFileSync(new URL('./status-donut.jsx', import.meta.url), 'utf8').replace(/^export default /, ''),
  },
});
