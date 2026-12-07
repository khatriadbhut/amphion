// The bridge contract: the ONLY way an app can reach anything outside its sealed frame.
//
//   app (sealed frame)  --postMessage-->  builder page  --POST /api/bridge-->  server
//
// • The app sends { amphion: 1, id, op, args }. It never names an app, version, person or frame:
//   the builder page adds its own frame id, and the server derives everything else from that frame.
// • Every op's arguments are validated with the schemas below; unknown keys are rejected.
// • What an app may touch is fixed by its version's declared capabilities (collections, queries,
//   actions, connections). Anything undeclared is refused, even if the person could see it elsewhere.

import { z } from 'zod';
import { SiteDomain, FetchParams } from './connections.js';

export const BRIDGE_VERSION = 1;

const name = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/, 'lowercase letters, digits and _ only');
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const scalar = z.union([z.string().max(20_000), z.number().finite(), z.boolean(), z.null()]);
/** A saved row: flat-ish JSON (scalars, lists of scalars, one level of small objects). */
const rowValue = z.union([scalar, z.array(scalar).max(200), z.record(z.string().regex(/^(?!__)[^\s]{1,64}$/), scalar)]);
// Field names: letters, digits, _; never starting with "__" (no __proto__ / __defineGetter__ tricks).
export const RowSchema = z.record(z.string().regex(/^(?!__)[A-Za-z_][A-Za-z0-9_]{0,63}$/), rowValue)
  .refine((r) => Object.keys(r).length <= 80, 'at most 80 fields');

export const OPS = {
  /** Who is using the app (name and title only). */
  me: z.object({}).strict(),
  /** Rows of one of the app's own collections. */
  list: z.object({
    collection: name,
    limit: z.number().int().min(1).max(2000).optional(), // default 2000
    after: id.optional(),                                  // page on from this row id
  }).strict(),
  /** Create (no id) or update (id + rev, rejected if someone saved in between) a row. */
  save: z.object({
    collection: name,
    row: RowSchema,
    id: id.optional(),
    rev: z.number().int().min(1).optional(),
  }).strict(),
  /** Remove a row of the app's own collection (rev = the version last seen; stale removes are refused). */
  remove: z.object({ collection: name, id, rev: z.number().int().min(1) }).strict(),
  /** Run a named, read-only company query the version declared. */
  query: z.object({ name, params: z.record(z.string(), z.union([z.string().max(200), z.number()])).optional() }).strict(),
  /** Run an admin-approved write action the version declared (e.g. mark a referral reviewed). */
  action: z.object({ name, params: z.record(z.string(), scalar).optional() }).strict(),
  /** Read an exact site through the builder proxy; only creators may test unapproved sites in drafts. */
  fetch: z.object({ site: SiteDomain, path: z.string().max(2000), params: FetchParams.optional() }).strict(),
  /** Send to an admin-approved connection (e.g. a Slack channel). Sensitive sends need confirmation. */
  send: z.object({ connection: name, payload: RowSchema }).strict(),
  /** Files people attach in the app (stored with the app). */
  files: z.object({ action: z.enum(['list', 'get', 'put', 'remove']), id: id.optional(), name: z.string().max(200).optional(), dataBase64: z.string().max(7_000_000).optional() }).strict(),
} as const;

export type Op = keyof typeof OPS;
export const OP_NAMES = Object.keys(OPS) as Op[];

/** Messages from the app to the builder page. `report` (crash checks) and `open` (links) are handled by the page itself. */
export const AppMessage = z.discriminatedUnion('kind', [
  z.object({ amphion: z.literal(BRIDGE_VERSION), kind: z.literal('call'), id: z.string().max(64), op: z.enum(OP_NAMES as [Op, ...Op[]]), args: z.unknown() }).strict(),
  z.object({ amphion: z.literal(BRIDGE_VERSION), kind: z.literal('report'), event: z.enum(['ready', 'error', 'height']), detail: z.string().max(2000).optional(), value: z.number().optional() }).strict(),
  // Links: the page decides (approved sites open directly; any other address needs the person's click).
  z.object({ amphion: z.literal(BRIDGE_VERSION), kind: z.literal('open'), url: z.string().max(4000) }).strict(),
]);
export type AppMessage = z.infer<typeof AppMessage>;

/** Replies from the builder page to the app. */
export interface BridgeReply {
  amphion: typeof BRIDGE_VERSION;
  kind: 'reply';
  id: string;
  ok: boolean;
  result?: unknown;
  error?: { code: BridgeErrorCode; message: string };
}

export type BridgeErrorCode =
  | 'bad_request'      // arguments don't match the contract
  | 'not_declared'     // the version didn't declare this collection / query / action / connection
  | 'forbidden'        // the person may not use or edit this app (or lost access)
  | 'frame_dead'       // the frame expired, navigated away, or the person signed out
  | 'conflict'         // someone else saved this row first
  | 'not_found'
  | 'rate_limited'
  | 'not_available'    // this building block is switched off or not set up
  | 'server_error';

/** What a version may touch. Stored in the version's spec; checked on every call. */
export const CapabilitiesSchema = z.object({
  collections: z.array(name).max(30).default([]),
  queries: z.array(name).max(20).default([]),
  actions: z.array(name).max(20).default([]),
  connections: z.array(name).max(20).default([]),
  sites: z.array(SiteDomain).max(20).optional(),
  files: z.boolean().default(false),
}).strict();
export type Capabilities = z.infer<typeof CapabilitiesSchema>;
