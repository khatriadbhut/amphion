import type { AppSpec } from '../../shared/app-spec.js';
import type { DB } from '../db/index.js';
import { hasPatientDetails } from './patient.js';
/** Keep known person names and patient identifiers out of the intent-only brief. The thread retains
 * the original request; this is a conservative filter, not a general de-identification service. */
export function intentOnly(db: DB, brief: AppSpec['brief'], request: string): AppSpec['brief'] {
  const names = (db.prepare('SELECT name FROM users').pluck().all() as string[]).filter(Boolean);
  if (hasPatientDetails(request)) names.push(...[...request.matchAll(/\b[A-Z][a-z]{1,30}[-']?[a-z]*\s+[A-Z][a-z]{1,30}[-']?[a-z]*\b/g)].map(m => m[0]));
  const safe = (line: string) => !names.some(name => line.toLowerCase().includes(name.toLowerCase())) && !hasPatientDetails(line)
    && !/\b(?:DOB|member\s*(?:ID|number)|MRN)\s*[:#]?\s*[\dA-Z-]{3,}/i.test(line);
  return { purpose: brief.purpose.filter(safe), askedFor: brief.askedFor.filter(safe), saidNoTo: brief.saidNoTo.filter(safe) };
}
