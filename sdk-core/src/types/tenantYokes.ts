/**
 * Wire types for the tenant-yokes endpoint family
 * (`/api/v1/tenant/marketplace/tenant-yokes`).
 *
 * These mirror the Rust structs in `backend/src/api/marketplace.rs` and
 * `backend/src/marketplace/yoke_materializer.rs`. Every schema here is
 * deliberately permissive about unknown keys: the hub adds fields to the
 * install summary and to a history revision faster than the published SDK
 * can follow, and a client that rejected them would turn an additive
 * backend change into a hard failure for every pinned consumer.
 */
import { z } from 'zod';

/**
 * A ruleset finding, as the hub reports it on an install. Only `message` is
 * relied upon by consumers (it is what surfaces as the error text on a
 * refusal), so the rest stays loose.
 */
export const YokeFindingZ = z
  .object({
    rule: z.string().optional(),
    severity: z.string().optional(),
    path: z.string().optional(),
    // Hub may send a path string or a structured span/locator object.
    subject: z.unknown().optional(),
    message: z.string().optional(),
  })
  .passthrough();
export type YokeFinding = z.infer<typeof YokeFindingZ>;

/**
 * `GET /tenant-yokes/:slug` — the installed document plus the source it was
 * compiled from.
 *
 * The backend serializes `source` with `skip_serializing_if = "Option::is_none"`,
 * so the key is *absent* rather than `null` when no Studio build persisted
 * one; a hub that sends an explicit `null` is accepted too. Callers should
 * test `typeof source === 'string'`, not truthiness of the key's presence.
 */
export const TenantYokeZ = z
  .object({
    yoke_doc: z.unknown(),
    source: z.string().nullish(),
    warnings: z.array(z.unknown()).optional(),
  })
  .passthrough();
export type TenantYoke = z.infer<typeof TenantYokeZ>;

/**
 * `POST /tenant-yokes` and `PUT /tenant-yokes/:slug` — what the materializer
 * inserted, the new revision, and the ruleset's report over the document.
 *
 * Every count is optional: the fields are non-optional in Rust, but pinning
 * them here would make the SDK the thing that breaks when a future summary
 * grows or renames a counter, for no caller benefit — the consumers pass the
 * summary through verbatim.
 */
export const InstallSummaryZ = z
  .object({
    apps_inserted: z.number().optional(),
    pages_inserted: z.number().optional(),
    schemas_inserted: z.number().optional(),
    revision: z.number().optional(),
    findings: z.array(YokeFindingZ).optional(),
  })
  .passthrough();
export type InstallSummary = z.infer<typeof InstallSummaryZ>;

/** One row of `GET /tenant-yokes/:slug/history`, newest revision last. */
export const TenantYokeRevisionZ = z
  .object({
    revision: z.number(),
    yoke_doc: z.unknown(),
    created_at: z.string().nullish(),
    actor_user_id: z.string().nullish(),
    source: z.string().nullish(),
  })
  .passthrough();
export type TenantYokeRevision = z.infer<typeof TenantYokeRevisionZ>;

/** The `{ revisions: [...] }` envelope the history endpoint returns. */
export const TenantYokeHistoryZ = z
  .object({ revisions: z.array(TenantYokeRevisionZ) })
  .passthrough();

/**
 * `POST /tenant-yokes/:slug/query` — what to run. The client never sends a
 * statement, only a declared query's `name` or a page block's
 * (`page`, `block`) pair; the hub resolves it against the installed
 * document. That asymmetry is the point: it is what keeps a caller from
 * smuggling arbitrary SQL past the document's own declarations.
 */
export interface YokeQueryRequest {
  /** A declared query, by name. */
  name?: string;
  /** With `block`: the page slug of the block whose statement runs. */
  page?: string;
  /** With `page`: the block id. */
  block?: string;
  /** With `page` + `block`: the `each` element inside the mounted view, by id. */
  element?: string;
  /** Arguments for the declared parameters; on a block they override its own `args`. */
  args?: Record<string, unknown>;
  /** The record `this` binds to (a detail page's record), by id. */
  this?: string;
}

/** Column names in projection order, rows as arrays in that same order. */
export const YokeQueryResultZ = z
  .object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.unknown())),
  })
  .passthrough();
export type YokeQueryResult = z.infer<typeof YokeQueryResultZ>;
