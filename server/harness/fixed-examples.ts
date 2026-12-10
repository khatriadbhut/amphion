import { isDeepStrictEqual } from 'node:util';
import type { AppSpec } from '../../shared/app-spec.js';

type Example = AppSpec['logic'][number]['examples'][number];
type SuppliedRows = { collection: AppSpec['collections'][number]; rows: Record<string, unknown>[] };

function numbers(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return [Number(value)];
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbers);
  return [];
}

function matchesRow(input: unknown, { collection, rows }: SuppliedRows): boolean {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const fields = new Set(collection.fields.filter(f => !f.patientDetail && f.type !== 'person').map(f => f.id));
  const entries = Object.entries(input).filter(([key]) => fields.has(key));
  return entries.length > 0 && rows.some(row => entries.every(([key, value]) => isDeepStrictEqual(row[key], value)));
}

/** The expected value itself is a number the person wrote ("net should be 55"). Only then can the person's word
 *  outrank a checked formula; an expected value the planner worked out from their inputs can be its own arithmetic slip. */
export function expectFromPerson(example: Example, requests: string[]): boolean {
  const numericTokens = /(?<![\p{L}\p{N}_])[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?(?![\p{L}\p{N}_])/giu;
  // Only numbers the person wrote in prose ("net should be 55"). Pasted rows (lines with tabs, pipes or several commas)
  // and dates are data the planner computes FROM, so its count or total matching one of them is a coincidence (10 Dec).
  const prose = (request: string) => request.split('\n').filter(line => !/\t|\|/.test(line) && (line.match(/,/g) ?? []).length < 3).join('\n')
    .replace(/\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/g, ' ')
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*/gi, ' ');
  const requestNumbers = new Set(requests.flatMap(request => [...prose(request).replaceAll('−', '-').matchAll(numericTokens)]
    .map(([token]) => Number(token.replaceAll(',', '')))));
  return numbers(example.expect).some(value => requestNumbers.has(value));
}

export function exampleUsesSuppliedValues(example: Example, requests: string[], supplied: SuppliedRows[]): boolean {
  const numericTokens = /(?<![\p{L}\p{N}_])[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?(?![\p{L}\p{N}_])/giu;
  const requestNumbers = new Set(requests.flatMap(request => [...request.replaceAll('−', '-').matchAll(numericTokens)]
    .map(([token]) => Number(token.replaceAll(',', '')))));
  if (numbers(example.expect).some(value => requestNumbers.has(value))) return true;
  const { rows, inputs } = example.ctx;
  return supplied.some(batch => {
    if (!batch.rows.length) return false;
    if (!Object.hasOwn(example.ctx, 'rows')) return true; // The preview's supplied rows are inherited by this example.
    if (matchesRow(inputs, batch)) return true;
    const examples = rows && typeof rows === 'object' ? (rows as Record<string, unknown>)[batch.collection.id] : undefined;
    return Array.isArray(examples) && examples.length > 0 && examples.every(row => matchesRow(row, batch));
  });
}
