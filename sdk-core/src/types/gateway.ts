import { z } from 'zod';

// ---------------------------------------------------------------------------
// Zod schemas — mirror DriveEntry + GatewayConnectionResponse from the Rust
// backend (backend/src/integrations/storage/).
// ---------------------------------------------------------------------------

export const DriveEntryZ = z.object({
  id: z.string(),
  name: z.string(),
  is_folder: z.boolean(),
  size_bytes: z.number().nullable(),
  mime_type: z.string().nullable(),
  modified_at: z.string().nullable(),
  parent_id: z.string().nullable(),
  content_hash: z.string().nullable(),
});
export type DriveEntry = z.infer<typeof DriveEntryZ>;

export const DriveEntryListZ = z.array(DriveEntryZ);

export const GatewayConnectionZ = z.object({
  connected: z.boolean(),
  account_label: z.string().nullable(),
  status: z.string().nullable(),
  // Root-folder restriction (null = whole drive). Nullish for back-compat with
  // older backends that don't return these fields.
  root_folder_id: z.string().nullish(),
  root_path: z.string().nullish(),
});
export type GatewayConnection = z.infer<typeof GatewayConnectionZ>;

// ---------------------------------------------------------------------------
// Access-log row — mirrors Rust AccessLogRow in backend/src/api/gateway.rs.
// ---------------------------------------------------------------------------

export const AccessLogRowZ = z.object({
  id: z.string(),
  provider: z.string(),
  actor_user_id: z.string(),
  actor_email: z.string(),
  action: z.string(),
  item_id: z.string().nullable(),
  item_path: z.string().nullable(),
  size_bytes: z.number().nullable(),
  source_ip: z.string().nullable(),
  user_agent: z.string().nullable(),
  at: z.string(),
});
export type AccessLogRow = z.infer<typeof AccessLogRowZ>;

// ---------------------------------------------------------------------------
// Watch-list entry — mirrors WatchEntry from backend/src/api/gateway.rs.
// ---------------------------------------------------------------------------

export const WatchEntryZ = z.object({
  id: z.string(),
  provider: z.string(),
  kind: z.string(),
  item_id: z.string(),
  item_path: z.string().nullable(),
  added_by: z.string(),
  created_at: z.string(),
});
export type WatchEntry = z.infer<typeof WatchEntryZ>;

// ---------------------------------------------------------------------------
// Version snapshot metadata — mirrors SnapshotMeta from the backend.
// ---------------------------------------------------------------------------

export const SnapshotMetaZ = z.object({
  version_seq: z.number(),
  content_hash: z.string(),
  size_bytes: z.number().nullable(),
  modified_at: z.string().nullable(),
  is_text: z.number(),
  captured_at: z.string(),
});
export type SnapshotMeta = z.infer<typeof SnapshotMetaZ>;

// ---------------------------------------------------------------------------
// Sweep report — mirrors SweepReport returned by POST /scan.
// ---------------------------------------------------------------------------

export const SweepReportZ = z.object({
  scanned: z.number(),
  new_versions: z.number(),
});
export type SweepReport = z.infer<typeof SweepReportZ>;
