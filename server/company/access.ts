// Who may run which company query. Follows the locked roles decision ("owner's credentials"):
//   • The app shows data using its CREATOR's access: the owner's groups must allow the query.
//   • If the admin marked the query "can't be shared outside these groups", the PERSON VIEWING must
//     be in those groups too.
// Checked on every bridge call, so removing someone from a group takes effect immediately.
// Defaults below; admin-editable in Settings later.

import type { Person } from '../auth/sessions.js';
import { findQuery } from './queries.js';

export interface QueryRule { groups: string[] | 'everyone'; shareOutsideGroups: boolean }

const REFERRAL_TEAMS = ['intake-ops', 'implementation', 'customer-success', 'founders', 'admins'];

/** Default rules: patient-detail queries are limited to referral teams and not shareable outside them; totals are open. */
export function ruleFor(name: string): QueryRule | undefined {
  const q = findQuery(name);
  if (!q) return undefined;
  return q.patientDetails ? { groups: REFERRAL_TEAMS, shareOutsideGroups: false } : { groups: 'everyone', shareOutsideGroups: true };
}

const inGroups = (p: Person, rule: QueryRule) => p.isAdmin || rule.groups === 'everyone' || p.groups.some((g) => (rule.groups as string[]).includes(g));

export function mayRunQuery(owner: Person, viewer: Person, name: string): { ok: true } | { ok: false; reason: string } {
  const rule = ruleFor(name);
  if (!rule) return { ok: false, reason: 'Unknown query.' };
  if (!inGroups(owner, rule)) return { ok: false, reason: 'The person who made this app doesn’t have access to this data.' };
  if (!rule.shareOutsideGroups && !inGroups(viewer, rule)) return { ok: false, reason: 'This data can’t be shared outside the teams that work with it.' };
  return { ok: true };
}
