import type { DB } from '../db/index.js';

/**
 * Stand-in for the company directory (e.g. Google Workspace / Okta).
 * In production, people and their groups come from single sign-on at login; Amphion never stores passwords.
 * These are fictional staff, one per team that the brief mentions.
 */
export const PEOPLE = [
  { id: 'usr_maya', name: 'Maya Okafor', title: 'Implementation lead', groups: ['implementation'], is_admin: 0 },
  { id: 'usr_tom', name: 'Tom Reyes', title: 'Intake operations', groups: ['intake-ops'], is_admin: 0 },
  { id: 'usr_lena', name: 'Lena Fischer', title: 'Customer success', groups: ['customer-success'], is_admin: 0 },
  { id: 'usr_raj', name: 'Raj Mehta', title: 'Sales', groups: ['sales'], is_admin: 0 },
  { id: 'usr_ines', name: 'Inés Duarte', title: 'Compliance', groups: ['compliance'], is_admin: 0 },
  { id: 'usr_kai', name: 'Kai Lindqvist', title: 'Engineering', groups: ['engineering'], is_admin: 0 },
  { id: 'usr_nora', name: 'Nora Adeyemi', title: 'Founder · admin', groups: ['founders', 'admins'], is_admin: 1 },
] as const;

const GROUP_NAMES: Record<string, string> = {
  implementation: 'Implementation', 'intake-ops': 'Intake operations',
  'customer-success': 'Customer success', sales: 'Sales', compliance: 'Compliance',
  engineering: 'Engineering', founders: 'Founders', admins: 'Admins',
};

/** The stand-in directory supplies groups; app access never grants access to individual people. */
export function directoryGroups(db: DB) {
  const groups = new Set<string>();
  for (const row of db.prepare('SELECT groups FROM users').all() as { groups: string }[]) {
    for (const group of JSON.parse(row.groups) as string[]) groups.add(group);
  }
  return [...groups].sort().map(id => ({ id, name: GROUP_NAMES[id] ?? id.replaceAll('-', ' ') }));
}

export function seedPeople(db: DB) {
  const upsert = db.prepare(`
    INSERT INTO users (id, name, email, title, groups, is_admin)
    VALUES (@id, @name, @email, @title, @groups, @is_admin)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, title = excluded.title,
      groups = excluded.groups, is_admin = excluded.is_admin`);
  db.transaction(() => {
    for (const p of PEOPLE) {
      upsert.run({ ...p, email: `${p.id.slice(4)}@staff.example`, groups: JSON.stringify(p.groups) });
    }
  })();
}
