/**
 * Shared TypeScript types + Zod schemas for the FastYoke public API.
 *
 * These mirror the Rust DTOs in `backend/src/api/*.rs`. Any wire-format
 * change on the server MUST be reflected here; CI should pin these against
 * a snapshot of the backend types.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// FSM
// ---------------------------------------------------------------------------

export const SchemaDefinitionZ = z.object({
  initial_state: z.string(),
  states: z.union([
    z.record(z.string(), z.unknown()),
    z.array(z.string()),
  ]).optional(),
  transitions: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        event_type: z.string(),
        guard: z.unknown().optional().nullable(),
        actions: z.array(z.unknown()).optional(),
        // Part 11: when true, firing this transition requires an electronic
        // signature. The workflow UI opens a signing modal instead of firing
        // directly. Absent/false = normal transition.
        requires_signature: z.boolean().optional(),
      }),
    )
    .optional(),
  ui_aliases: z.record(z.string(), z.string()).optional(),
});
export type SchemaDefinition = z.infer<typeof SchemaDefinitionZ>;

export const SchemaResponseZ = z.object({
  id: z.string(),
  tenant_id: z.string(),
  name: z.string(),
  version: z.number(),
  schema_json: SchemaDefinitionZ,
  is_active: z.boolean(),
  created_at: z.string(),
  entity_name: z.string().optional().nullable(),
  /// `true` when this schema is a copy of a master template
  /// from the organization's master tenant. Editors render inherited
  /// rows as read-only. Optional so older servers without migration
  /// 0030 / migrations_tenant/0002 still parse.
  inherited_from_master: z.boolean().optional(),
  /// The app that owns this FSM, resolved server-side via
  /// `app_fsm_schemas`. Present on the single-schema fetch when the
  /// schema is mapped to an app; drives the FSM Designer's
  /// "+ reference a rule" guard affordance. Absent/null for unmapped
  /// schemas and on list/create responses.
  app_id: z.string().nullable().optional(),
});
export type SchemaResponse = z.infer<typeof SchemaResponseZ>;

export const JobResponseZ = z.object({
  id: z.string(),
  tenant_id: z.string(),
  schema_id: z.string(),
  schema_name: z.string().optional(),
  current_state: z.string(),
  context_record_id: z.string().optional().nullable(),
  updated_at: z.string(),
  context_entity_name: z.string().optional().nullable(),
  context_label: z.string().optional().nullable(),
  /** Parsed data_payload of the linked context entity record. */
  context_payload: z.record(z.string(), z.unknown()).optional().nullable(),
  generated_tokens: z.array(z.string()).optional(),
});
export type JobResponse = z.infer<typeof JobResponseZ>;

export const EventLogEntryZ = z.object({
  id: z.string(),
  job_id: z.string(),
  event_type: z.string(),
  from_state: z.string().nullable(),
  to_state: z.string(),
  timestamp: z.string(),
  actor: z.string().optional().nullable(),
  reason: z.string().optional().nullable(),
});
export type EventLogEntry = z.infer<typeof EventLogEntryZ>;

// Payload-snapshot ledger captured around every
// FSM transition. Companion to event_log; payload_before /
// payload_after carry the bound entity's data_payload before/after
// the transition's actions ran. Both fields arrive as JSON-encoded
// strings (the backend stores them as TEXT) so a downstream consumer
// can apply its own zod / serde shape on the parsed object.
export const FsmAuditLogEntryZ = z.object({
  id: z.string(),
  job_id: z.string(),
  event_log_id: z.string().nullable(),
  from_state: z.string().nullable(),
  to_state: z.string(),
  event_type: z.string(),
  payload_before: z.string().optional().nullable(),
  payload_after: z.string().optional().nullable(),
  timestamp: z.string(),
});
export type FsmAuditLogEntry = z.infer<typeof FsmAuditLogEntryZ>;

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

export const EntityResponseZ = z.object({
  id: z.string(),
  tenant_id: z.string(),
  entity_name: z.string(),
  data_payload: z.record(z.string(), z.unknown()),
  created_at: z.string(),
  updated_at: z.string(),
});
export type EntityResponse = z.infer<typeof EntityResponseZ>;

// ---------------------------------------------------------------------------
// Pages (UI templates)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Extensions (public SDK)
// ---------------------------------------------------------------------------

export const ExtensionManifestComponentZ = z.object({
  name: z.string(),
  block_type: z.string(),
  display_name: z.string().optional(),
  default_config: z.record(z.string(), z.unknown()).optional(),
  /** The typed props of a Yoke component (the app's language declares them). */
  props: z.array(z.unknown()).optional(),
  /** The `using sdk` grant that narrows the component's client (`sdk:read`, …);
   *  absent for an uploaded extension, which keeps the extension's full token. */
  grant: z.array(z.string()).optional(),
});
export type ExtensionManifestComponent = z.infer<typeof ExtensionManifestComponentZ>;

export const ExtensionManifestPageZ = z.object({
  name: z.string(),
  path: z.string(),
  grant: z.array(z.string()).optional(),
});
export type ExtensionManifestPage = z.infer<typeof ExtensionManifestPageZ>;

export const ExtensionManifestZ = z.object({
  id: z.string(),
  version: z.string(),
  components: z.array(ExtensionManifestComponentZ).optional().default([]),
  pages: z.array(ExtensionManifestPageZ).optional().default([]),
  required_scopes: z.array(z.string()),
  fastyoke_sdk: z.string().optional().nullable(),
});
export type ExtensionManifest = z.infer<typeof ExtensionManifestZ>;

export const ExtensionResponseZ = z.object({
  id: z.string(),
  tenant_id: z.string(),
  extension_id: z.string(),
  version: z.string(),
  manifest: ExtensionManifestZ,
  bundle_sha256: z.string(),
  bundle_size: z.number(),
  is_active: z.boolean(),
  uploaded_by: z.string(),
  created_at: z.string(),
});
export type ExtensionResponse = z.infer<typeof ExtensionResponseZ>;

export const MintTokenResponseZ = z.object({
  token: z.string(),
  expires_at: z.number(),
  scopes: z.array(z.string()),
  ext_id: z.string(),
});
export type MintTokenResponse = z.infer<typeof MintTokenResponseZ>;

export const PageResponseZ = z.object({
  id: z.string(),
  tenant_id: z.string(),
  name: z.string(),
  slug: z.string(),
  is_public: z.boolean(),
  layout_json: z.unknown(),
  created_at: z.string(),
  updated_at: z.string(),
  has_password: z.boolean(),
  link_expires_at: z.string().optional().nullable(),
  entity_name: z.string().optional().nullable(),
  title_field: z.string().optional().nullable(),
});
export type PageResponse = z.infer<typeof PageResponseZ>;
