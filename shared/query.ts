import type { z } from 'zod';
import type { FieldSchema } from './app-spec.js';

type Field = z.infer<typeof FieldSchema>;

/** Column metadata travels with the rows in the existing query bridge reply. Null means no value. */
export interface QueryColumn {
  name: string;
  type: Exclude<Field['type'], 'email' | 'phone'>;
  values?: string[];
  tones?: Field['tones'];
}
