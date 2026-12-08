// Who may use or edit an app. Groups come from the company directory (stand-in: server/auth/people.ts).
// access = { use: [...], edit: [...] } where every entry is a directory group.

import type { Person } from '../auth/sessions.js';
import { json } from '../db/index.js';

export interface AppRow {
  id: string;
  title: string;
  owner_id: string;
  draft_version_id: string | null;
  published_version_id: string | null;
  revision: number;
  data_schema_version: number;
  access: string;
  archived: number;
}

export interface Access { use: string[]; edit: string[] }

export function accessOf(app: AppRow): Access {
  const a = json<Partial<Access>>(app.access, {});
  return { use: a.use ?? [], edit: a.edit ?? [] };
}

const matches = (person: Person, list: string[]) => list.some((x) => person.groups.includes(x));

export function canEdit(person: Person, app: AppRow): boolean {
  if (app.archived) return false;
  return person.isAdmin || app.owner_id === person.id || matches(person, accessOf(app).edit);
}

export function canUse(person: Person, app: AppRow): boolean {
  if (app.archived) return false;
  return canEdit(person, app) || matches(person, accessOf(app).use);
}

/** My apps and Connections list people's apps only: lab fixtures and prompt-tuning tries are developer tools. */
const LAB_APP = /^(Example · |Try · )|^(Kit specimen|Sealed frame demo|Attack lab|Navigator)( \(old\))?$/;
export function isUserApp(title: string): boolean {
  return !LAB_APP.test(title);
}
