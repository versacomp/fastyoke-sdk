/**
 * @fastyoke/sdk-core — public entry point.
 *
 * Framework-agnostic wire layer: REST clients, realtime WebSocket
 * client, and shared TypeScript / zod schemas. Consumed by every
 * framework binding (@fastyoke/sdk, @fastyoke/sdk-vue, ...).
 */

// Transport primitives
export { ApiError, type Fetcher, type ClientConfig } from './client/core';

// REST clients
export {
  SchemasClient,
  type ListSchemasParams,
  type CreateSchemaInput,
} from './client/schemas';
export {
  JobsClient,
  type ListJobsParams,
  type CreateJobInput,
  type TransitionInput,
  type CancelInput,
} from './client/jobs';
export {
  EntitiesClient,
  JobStateEntryZ,
  JobStatesBatchResponseZ,
  ResolvedLabelsZ,
  JOB_STATES_BATCH_MAX_IDS,
  LABELS_MAX_IDS_PER_ENTITY,
  type ListEntitiesParams,
  type PagedEntityResponse,
  type JobStateEntry,
  type JobStatesBatchResponse,
  type ResolvedLabels,
} from './client/entities';
export { PagesClient } from './client/pages';
export {
  TenantYokesClient,
  yokeErrorMessage,
  type TenantYokesConfig,
} from './client/tenant_yokes';
export {
  TenantYokeZ,
  InstallSummaryZ,
  TenantYokeRevisionZ,
  TenantYokeHistoryZ,
  YokeFindingZ,
  YokeQueryResultZ,
  type TenantYoke,
  type InstallSummary,
  type TenantYokeRevision,
  type YokeFinding,
  type YokeQueryRequest,
  type YokeQueryResult,
} from './types/tenantYokes';
export {
  FilesClient,
  type FileRef,
  isFileRef,
  extractFileId,
} from './client/files';
export { ExtensionsClient } from './client/extensions';
export {
  RealtimeClient,
  type RealtimeEvent,
  type RealtimeListener,
  type TransitionRealtimeEvent,
  type EntityMutationRealtimeEvent,
  type NoteMutationRealtimeEvent,
  type NotificationRealtimeEvent,
  type MessageRealtimeEvent,
  type PresenceRealtimeEvent,
  type TypingRealtimeEvent,
  type WebSocketLike,
  type SocketFactory,
  type RealtimeClientOptions,
} from './client/realtime';
export {
  type ImportPreviewItem,
  type ImportPreviewResponse,
  type ImportedItem,
  type ImportCommitResponse,
  type ImportRequestInput,
  ImportClient,
} from './client/schemas_import';
export {
  BridgesClient,
  type BridgeSurfaceDto,
  type BridgeActionDto,
  type BridgeConfigDto,
  type PreviewInput,
  type SpawnInput,
  type SpawnResult,
} from './client/bridges';
export {
  ConversionsClient,
  type ForEntityResponse,
  type ConvertActionDto,
  type DownstreamListDto,
  type UpstreamRefDto,
  type ConvertResult,
  type ConvertInput,
} from './client/conversions';
export {
  LineItemsClient,
  type LineItemConfigDto,
  type AddLineInput,
  type UpdateLineInput,
  type RemoveLineInput,
  type LineResult,
  type RemoveResult,
} from './client/line_items';
export {
  PaymentsClient,
  type PaymentConfigDto,
  type PaymentDto,
  type RecordPaymentInput,
  type RecordResult,
} from './client/payments';
export {
  BookingClient,
  PublicBookingClient,
  type PublicBookingConfig,
  type PublicResource,
  type BookingView,
  type ResourceAvailability,
  type PublicReserveInput,
  type PublicReserveOutcome,
  type ManageView,
  type AvailabilityQuery,
  type ReserveInput,
  type ReserveOutcome,
  type PortalTokenOutcome,
  type MarkDepositPaidOutcome,
} from './client/booking';
export { NotesClient } from './client/entity_notes';
export {
  NoteAttachmentZ,
  NoteZ,
  NoteListZ,
  MentionableUserZ,
  type NoteAttachment,
  type Note,
  type SubjectKind,
  type CreateNoteInput,
  type UpdateNoteInput,
  type MentionableUser,
} from './types/notes';
export { NotificationsClient } from './client/notifications';
export {
  NotificationZ,
  NotificationListZ,
  type Notification,
} from './types/notifications';
export { GatewayClient, GATEWAY_PROVIDERS, type GatewayProviderId } from './client/gateway';
export {
  DriveEntryZ,
  DriveEntryListZ,
  GatewayConnectionZ,
  AccessLogRowZ,
  WatchEntryZ,
  SnapshotMetaZ,
  SweepReportZ,
  type DriveEntry,
  type GatewayConnection,
  type AccessLogRow,
  type WatchEntry,
  type SnapshotMeta,
  type SweepReport,
} from './types/gateway';

// Shared types + zod schemas — common
export {
  type SchemaDefinition,
  type SchemaResponse,
  type JobResponse,
  type EventLogEntry,
  type FsmAuditLogEntry,
  type EntityResponse,
  type PageResponse,
  type ExtensionManifest,
  type ExtensionManifestComponent,
  type ExtensionManifestPage,
  type ExtensionResponse,
  type MintTokenResponse,
  SchemaDefinitionZ,
  SchemaResponseZ,
  JobResponseZ,
  EventLogEntryZ,
  FsmAuditLogEntryZ,
  EntityResponseZ,
  PageResponseZ,
  ExtensionManifestZ,
  ExtensionResponseZ,
  MintTokenResponseZ,
} from './types/common';

// Forms v2 — types + zod schemas
export {
  type FieldType,
  type FormAttachmentRef,
  type FormField,
  type FormFieldSource,
  type FormPageV2,
  type FormSection,
  type FormSignature,
  type FormTheme,
  type FormThemeHeader,
  type RoutingEntry,
  type RoutingRule,
  type FieldsSchemaV2,
  type FormSchema,
  FieldTypeZ,
  FormAttachmentRefZ,
  FormFieldZ,
  FormFieldSourceZ,
  FormPageV2Z,
  FormSectionZ,
  FormSignatureZ,
  FormThemeZ,
  FormThemeHeaderZ,
  RoutingEntryZ,
  RoutingRuleZ,
  FieldsSchemaV2Z,
  FormSchemaZ,
} from './types/forms';

// Entity-annotation adapter — drives CRUD Scaffold Builder zod emission.
// The `FieldType` re-export is aliased to avoid collision with the Forms
// FieldType from ./types/forms — same name, different vocabulary.
export {
  type EntityFieldAnnotation,
  type FieldType as LcapFieldType,
  entityAnnotationToZod,
} from './types/entityAnnotation';

// ---------------------------------------------------------------------------
// FastYokeClient — composite handle bundling every REST + realtime client
// behind a single object. Both `@fastyoke/sdk` (React) and `@fastyoke/sdk-vue`
// wrap this same handle through `FastYokeProvider` / `FastYokePlugin`
// respectively. Phase F.2 — additive, no v0.4 breaking change.
// ---------------------------------------------------------------------------

import { EntitiesClient } from './client/entities';
import { JobsClient } from './client/jobs';
import { SchemasClient } from './client/schemas';
import { PagesClient } from './client/pages';
import { TenantYokesClient } from './client/tenant_yokes';
import { FilesClient } from './client/files';
import { ExtensionsClient } from './client/extensions';
import { RealtimeClient } from './client/realtime';
import { BridgesClient } from './client/bridges';
import { ConversionsClient } from './client/conversions';
import { LineItemsClient } from './client/line_items';
import { PaymentsClient } from './client/payments';
import { BookingClient } from './client/booking';
import { NotesClient } from './client/entity_notes';
import { NotificationsClient } from './client/notifications';
import { GatewayClient } from './client/gateway';
import type { ClientConfig } from './client/core';
import type { SocketFactory } from './client/realtime';

export interface FastYokeClient {
  entities: EntitiesClient;
  jobs: JobsClient;
  schemas: SchemasClient;
  pages: PagesClient;
  tenantYokes: TenantYokesClient;
  files: FilesClient;
  extensions: ExtensionsClient;
  realtime: RealtimeClient;
  bridges: BridgesClient;
  conversions: ConversionsClient;
  lineItems: LineItemsClient;
  payments: PaymentsClient;
  notes: NotesClient;
  notifications: NotificationsClient;
  gateway: GatewayClient;
  booking: BookingClient;
}

/**
 * Optional companion knobs accepted by {@link createFastYokeClient} alongside
 * the shared {@link ClientConfig}. Today this only carries `socketFactory`
 * (used by tests + non-browser transports to swap the WebSocket constructor),
 * but the option object is the forward-compatible escape hatch for any future
 * cross-cutting config that doesn't belong on the per-client `ClientConfig`.
 */
export interface CreateFastYokeClientOptions {
  /**
   * Forwarded to {@link RealtimeClient}. Defaults to the global `WebSocket`
   * constructor inside the realtime client when unset.
   */
  socketFactory?: SocketFactory;
}

/**
 * Build a {@link FastYokeClient} composite from a single {@link ClientConfig}.
 *
 * `RealtimeClient` has its own option shape (`RealtimeClientOptions`) — it
 * only needs `tenantId` + optional `baseUrl` + optional `socketFactory`, not
 * the full transport config. We bridge that here so callers can pass one
 * `ClientConfig` and get back every client wired up consistently.
 */
export function createFastYokeClient(
  config: ClientConfig,
  options: CreateFastYokeClientOptions = {},
): FastYokeClient {
  return {
    entities: new EntitiesClient(config),
    jobs: new JobsClient(config),
    schemas: new SchemasClient(config),
    pages: new PagesClient(config),
    tenantYokes: new TenantYokesClient(config),
    files: new FilesClient(config),
    extensions: new ExtensionsClient(config),
    realtime: new RealtimeClient({
      tenantId: config.tenantId,
      baseUrl: config.baseUrl,
      socketFactory: options.socketFactory,
    }),
    bridges: new BridgesClient(config),
    conversions: new ConversionsClient(config),
    lineItems: new LineItemsClient(config),
    payments: new PaymentsClient(config),
    notes: new NotesClient(config),
    notifications: new NotificationsClient(config),
    gateway: new GatewayClient(config),
    booking: new BookingClient(config),
  };
}
