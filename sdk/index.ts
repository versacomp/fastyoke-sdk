/**
 * @fastyoke/sdk — public entry point.
 *
 * This file defines the full public surface for React consumers.
 * Anything not re-exported here is internal and may change without
 * notice. The wire layer (REST clients, realtime, shared types,
 * zod schemas) is re-exported from @fastyoke/sdk-core — sdk-vue
 * and any future framework binding consume the same package.
 *
 * Host app code and (eventually) extension code should only import
 * from `@fastyoke/sdk`, never from relative paths inside the SDK
 * tree.
 */

// Components declared in the Yoke language (component design §5, §7):
// the grant-narrowed client's refusal, and the props a mount delivers.
export { NoGrant, grantAllows, requireGrant, type GrantWord } from './react/context';
export {
  ExtensionPropsProvider,
  useProps,
  usePropsRecord,
  type ExtensionPropsValue,
  type PropRecord,
} from './react/props';
export { usePermissions, type PermissionsResult } from './react/permissions';
// Single-page app pages: the URL contract a mounted page receives, the
// router sync and the leave guard.
export {
  ExtensionPageProvider,
  LeaveGuardContext,
  SpaRouterSync,
  useLeaveGuard,
  useSpaRoute,
  type LeaveGuardValue,
  type SpaRoute,
} from './react/spa';

// Wire layer — re-exported from sdk-core. Identical names; consumers
// see no breaking change.
export {
  ApiError,
  type Fetcher,
  type ClientConfig,
  SchemasClient,
  type ListSchemasParams,
  type CreateSchemaInput,
  JobsClient,
  type ListJobsParams,
  type CreateJobInput,
  type TransitionInput,
  type CancelInput,
  EntitiesClient,
  type ListEntitiesParams,
  type PagedEntityResponse,
  type JobStateEntry,
  type JobStatesBatchResponse,
  type ResolvedLabels,
  JOB_STATES_BATCH_MAX_IDS,
  LABELS_MAX_IDS_PER_ENTITY,
  JobStateEntryZ,
  JobStatesBatchResponseZ,
  ResolvedLabelsZ,
  PagesClient,
  FilesClient,
  type FileRef,
  isFileRef,
  extractFileId,
  ExtensionsClient,
  RealtimeClient,
  type RealtimeEvent,
  type RealtimeListener,
  type TransitionRealtimeEvent,
  type EntityMutationRealtimeEvent,
  type NoteMutationRealtimeEvent,
  type NotificationRealtimeEvent,
  type WebSocketLike,
  type SocketFactory,
  type RealtimeClientOptions,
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
  type EntityFieldAnnotation,
  type LcapFieldType,
  entityAnnotationToZod,
  type ImportPreviewItem,
  type ImportPreviewResponse,
  type ImportedItem,
  type ImportCommitResponse,
  type ImportRequestInput,
  ImportClient,
  BridgesClient,
  type BridgeSurfaceDto,
  type BridgeActionDto,
  type BridgeConfigDto,
  type PreviewInput,
  type SpawnInput,
  type SpawnResult,
  ConversionsClient,
  type ForEntityResponse,
  type ConvertActionDto,
  type DownstreamListDto,
  type UpstreamRefDto,
  type ConvertResult,
  type ConvertInput,
  LineItemsClient,
  type LineItemConfigDto,
  type AddLineInput,
  type UpdateLineInput,
  type RemoveLineInput,
  type LineResult,
  type RemoveResult,
  PaymentsClient,
  type PaymentConfigDto,
  type PaymentDto,
  type RecordPaymentInput,
  type RecordResult,
  NotesClient,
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
  NotificationsClient,
  NotificationZ,
  NotificationListZ,
  type Notification,
  GatewayClient,
  GATEWAY_PROVIDERS,
  type GatewayProviderId,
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
} from '@fastyoke/sdk-core';

// React-only surface — context, hooks, components. Stays in sdk.
export {
  FastYokeProvider,
  useFastYoke,
  type FastYokeContextValue,
  type FastYokeProviderProps,
} from './react/context';

export {
  ExtensionProvider,
  StaticExtensionProvider,
  useExtensionRegistry,
  type StaticBundle,
  type ExtensionProviderProps,
  type ExtensionRegistryValue,
  type LoadedExtension,
  type ExtensionBlockProps,
  type ExtensionPageProps,
  type CustomBlockDescriptor,
} from './react/ExtensionRegistry';
export { ExtensionErrorBoundary } from './react/ExtensionErrorBoundary';

export {
  useEntities,
  useEntity,
  useJobs,
  useJob,
  useJobHistory,
  useJobAudit,
  useSchemas,
  useSchema,
  useActiveSchemas,
  useNotes,
  useNotifications,
  useCreateEntity,
  useUpdateEntity,
  useDeleteEntity,
  useSpawnJob,
  useTransitionJob,
  useCancelJob,
  type ReadHookResult,
  type RealtimeOptions,
  type CreateEntityArgs,
  type UpdateEntityArgs,
  type DeleteEntityArgs,
  type TransitionJobArgs,
  type CancelJobArgs,
} from './react/hooks';

export {
  WorkflowHistory,
  type WorkflowHistoryProps,
} from './react/WorkflowHistory';

export {
  FilePayloadView,
  type FilePayloadViewProps,
} from './react/FilePayloadView';

export {
  FsmTimeline,
  type FsmTimelineProps,
} from './react/fsm-viewer/FsmTimeline';
export {
  FsmViewer,
  type FsmViewerProps,
  type FsmViewerMode,
} from './react/fsm-viewer/FsmViewer';
export {
  FsmAuditDiff,
  type FsmAuditDiffProps,
  matchAuditEntry,
} from './react/fsm-viewer/FsmAuditDiff';
export type {
  EntityHistoryEntry,
  EntityState,
  TransitionRequestHandler,
  ViewerSchema,
  ViewerTransition,
} from './react/fsm-viewer/types';

export {
  SmartField,
  type SmartFieldProps,
  type SmartFieldMode,
} from './react/lcap/SmartField';
export type { SmartFieldDensity } from './react/lcap/components/types';
export {
  resolveSmartField,
  resolveFieldType,
  type ResolvedSmartField,
  type ResolvedFieldType,
} from './react/lcap/resolver';

// Input-mask helpers — UI utility, stays in sdk.
export {
  applyMask,
  applyMaskWithCaret,
  type MaskOptions,
} from './utils/inputMask';

export { WorkflowSection } from './react/workflow/WorkflowSection';
export type { WorkflowSectionProps } from './react/workflow/WorkflowSection';
export { SigningModal } from './react/workflow/SigningModal';
export type {
  SigningModalProps,
  SignatureSummary,
  SignatureInput,
} from './react/workflow/SigningModal';
export { useGatedTransition } from './react/workflow/useGatedTransition';
export type {
  GatedTransition,
  TransitionOutcome,
  UseGatedTransition,
} from './react/workflow/useGatedTransition';
export { useEntityJobs } from './react/workflow/useEntityJobs';
export { useEntityEventLog } from './react/workflow/useEntityEventLog';

export { LeftNavShell } from './react/shells/LeftNavShell';
export { TopNavShell } from './react/shells/TopNavShell';
export { TopBarSideRailShell } from './react/shells/TopBarSideRailShell';
export { ThemeStyle } from './react/shells/ThemeStyle';
export type { ShellProps } from './react/shells/LeftNavShell';
export type { ThemeStyleProps } from './react/shells/ThemeStyle';
