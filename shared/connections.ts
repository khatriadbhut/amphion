import { z } from 'zod';

/** One exact host, without a scheme, port, path, wildcard or credentials. */
export const SiteDomain = z.string().trim().toLowerCase().min(1).max(253).refine(value => {
  try {
    const u = new URL(`https://${value}`);
    return u.hostname === value && !u.port && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash && !value.endsWith('.');
  } catch { return false; }
}, 'Enter an exact domain, such as api.example.com.');
export const FetchParams = z.object({
  method: z.enum(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
  query: z.record(z.string().max(100), z.string().max(500)).refine(v => Object.keys(v).length <= 40).optional(),
  body: z.record(z.string().max(100), z.union([z.string().max(20_000), z.number().finite(), z.boolean(), z.null()])).optional(),
}).strict();
export type FetchOptions = z.input<typeof FetchParams>;
export interface SendHeld { status: 'held'; confirmationId: string }
export interface SendReview { id: string; destination: string; payload: Record<string, unknown>; expiresAt: string }
