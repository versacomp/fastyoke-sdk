# Changelog

All notable changes to `@fastyoke/sdk` land here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

While the package is pre-1.0 **no minor version is guaranteed stable** — any release may change wire shapes, rename types, or move exports. Pin an exact version in your `package.json` and bump deliberately.

## [Unreleased]

### Added

- **`usePermissions()`.** The signed-in user's permission names and a `has(permission)` check, read from `/me/permissions` through the provider's fetcher, so a Yoke component can hide a control by role the way the host's own blocks do. Presentation only: the server still enforces every permission on the route that acts.

## [0.6.0] — 2026-09-25

### Added

- **Single-page app pages.** `ExtensionPageProps` gains `base`, `subpath` and `navigate` (additive; a page that only read `path` renders unchanged): the host mounts a custom page at `:page_slug/*` and delivers the URL remainder, so a page owns its URL space and deep links survive a reload. `useSpaRoute()` reads the contract from context at any depth (`{ base, subpath, search, navigate }`); `<SpaRouterSync route>` keeps a `react-router` `<MemoryRouter>` in step with it in both directions and holds no state; `useLeaveGuard(dirty)` asks before an unload or a shell navigation leaves a dirty page. `react-router-dom` is an optional peer, vended by the host at `/shared/react-router.mjs` for both the `react-router` and `react-router-dom` specifiers.
- **`StaticExtensionProvider`.** A registry over bundles the host names directly (`{ row, url }[]`, a tenant id and a fetcher), for a design surface that builds a draft's components on the hub and mounts them live: no `extensions/list`, no minted token; each component renders under a provider on the given fetcher, narrowed to its manifest grant.

## [0.5.0] — 2026-09-25

### Added

- **Grant-narrowed clients for Yoke components.** A manifest component or page entry may carry `grant` (`sdk:read`, `sdk:write`, `sdk:fsm`, `sdk:files`, `sdk:forms`); the extension registry mounts such an entry in a `FastYokeProvider` with that `grant`, and the write hooks (`useCreateEntity`, `useUpdateEntity`, `useDeleteEntity`) and workflow hooks (`useSpawnJob`, `useTransitionJob`, `useCancelJob`) throw `NoGrant` at call time when the grant excludes them. Entries without `grant` (uploaded extensions) are unchanged. `grantAllows` and `requireGrant` are exported for hosts.
- **Props at the boundary.** `ExtensionPropsProvider` (set by the host around a mounted component) and `useProps<P>()` / `usePropsRecord()` deliver a component's resolved `use` arguments and the page's record. `ExtensionManifestComponent.props` carries the typed props the app declares.

## [0.4.0] — 2026-07-11

Electronic-signature gating for FSM transitions (21 CFR Part 11). A transition can now be flagged as signature-required; the workflow UI intercepts it and collects a compliant electronic signature — identity re-authentication, a stated *meaning*, and explicit consent — before the transition fires. Minor bump: pure additions plus one optional field on an existing type, so consumers pinned to `^0.3.x` keep working unchanged and opt in by bumping their pin.

### Added

- **`<SigningModal />` — electronic signature dialog.** Collects a password re-authentication, a signature **meaning** (the reason the signer is applying their signature), and an explicit consent acknowledgement, all validated with `zod` before submission. The submit stays disabled until every field is satisfied. Exported alongside its `SigningModalProps`, `SignatureSummary`, and `SignatureInput` types. The meaning field is accessibility-labeled.
- **`useGatedTransition` hook.** Centralizes the signing ceremony so every action surface enforces the signature gate identically: a gated transition opens the signing flow and only fires after a valid signature is captured; an ungated transition fires directly. Returns a `TransitionOutcome`, and is exported with its `GatedTransition` and `UseGatedTransition` types. Use this instead of wiring `SigningModal` into each surface by hand.

### Changed

- **`ViewerTransition` gains an optional `requires_signature?: boolean`.** When `true`, the workflow viewer opens the signing modal instead of firing the transition directly. Absent or `false` preserves the prior behavior, so the field is non-breaking for existing schemas and consumers.
- **`<WorkflowSection />`** now routes `requires_signature` transitions through the signing modal rather than firing them immediately.

## [0.3.0] — 2026-05-08

FSM observability surface. Adds the audit-ledger client + hook, the `<FsmTimeline />` / `<FsmViewer />` workflow visualizers, and a `renderHistoryDetail` render-prop with the `<FsmAuditDiff />` companion for inline diff disclosures. Minor bump: pure additions, no existing method-signature changes; consumers pinned to `^0.2.x` keep working unchanged and opt into the new exports by bumping their pin.

### Added

- **Payload-snapshot audit ledger.** New `useJobAudit(jobId)` hook + `JobsClient.audit(id)` method backed by `GET /api/v1/tenant/jobs/:id/audit`. Returns `FsmAuditLogEntry[]` (one row per transition) with `payload_before` / `payload_after` snapshots of the bound entity's `data_payload`. Both fields arrive as JSON-encoded strings — parse with whatever shape your domain expects. Companion to `useJobHistory` (which carries metadata only); use the audit hook when you need the diff a replay engine consumes. Realtime-aware: refetches on every transition for `id`.
- **`<FsmTimeline />` `renderHistoryDetail` render-prop + `<FsmAuditDiff />` companion.** Timeline now accepts a `renderHistoryDetail(entry, index) => ReactNode | null` prop that renders an inline `<details>` disclosure under each history row. Pair with the new `<FsmAuditDiff audit={row} />` component and the `matchAuditEntry(audit, entry)` helper to surface payload before/after diffs without the host having to roll its own diff UI. Render-prop returns `null` to suppress the disclosure for that row, so audit-less history rows stay clean.
- **`<FsmTimeline />` + `<FsmViewer />` exports.** Drop-in workflow visualizers for ISVs embedding FastYoke flows in their own apps. Two physically-separate exports so tree-shaking is deterministic:
  - `FsmTimeline` — standalone vertical timeline. Pure HTML/Tailwind classes; zero reactflow, zero elkjs. Renders the current state, newest-first history (with humanized `__created__` / `__admin_cancel__` sentinels), and a next-actions row driven by the schema's outgoing transitions. Mobile-friendly; meant for L1 support and field-tech surfaces.
  - `FsmViewer` — composes `FsmTimeline` with a `React.lazy`-imported reactflow canvas. Smart-default mode: `entity` supplied → operator (timeline only); `entity` omitted → engineer (canvas only). Pass `mode='dual'` for both; `mode='operator' | 'engineer'` to lock the surface and hide the built-in mode switcher.
  - Viewer is **transition-agnostic**: `onTransitionRequest(targetState, payload?)` callback hands the host a state name; the host translates to its `event_type` vocabulary and fires `POST /tenant/jobs/:id/transition` itself. Rejected promises surface as a brief error tone on the originating button.
  - Composable types: `EntityState = { current_state, history? }` is host-assembled from `/tenant/jobs/:id` + the event_log endpoint. Viewer never fetches.

## [0.2.0] — 2026-04-21

Real-data extensions. The SDK graduates from "typed clients + extension primitives" to a full React hook surface that reads, writes, and subscribes to a tenant's live data — so LLM-authored extensions can stop shipping seed-data stubs and start rendering the real workflow state. Minor bump: surface grows, no existing method signatures break; external extensions pinned to `^0.1.x` keep working against 0.1.3 and opt into the new hooks by bumping their pin.

### Added

- **Entity CRUD completion.** `EntitiesClient.create(kind, dataPayload, options?)` and `EntitiesClient.delete(kind, id)` round out the client; `patch` and `list` / `get` were already present. `delete` is a hard delete — no tombstone, no `deleted_at`. Audit history comes from FSM-owned entities via `event_log`.
- **React data hooks.** Eight read hooks (`useEntities`, `useEntity`, `useJobs`, `useJob`, `useJobHistory`, `useSchemas`, `useSchema`, `useActiveSchemas`) returning `{ data, loading, error, refetch }`, and six action hooks (`useCreateEntity`, `useUpdateEntity`, `useDeleteEntity`, `useSpawnJob`, `useTransitionJob`, `useCancelJob`) returning `{ <verb>, loading, error, result }`. Reads cancel cleanly on dep change + unmount via AbortSignal; actions are mount-ref guarded so post-unmount resolves don't set state. No optimistic updates — `loading=true` holds until the round-trip completes, keeping the SDK free of host-store coupling.
- **`<WorkflowHistory jobId={...} />`** drop-in component over `useJobHistory`. Humanizes `__created__` / `__admin_cancel__` event-type sentinels, renders em-dash placeholders for null actor/reason, and ships with inline styling so iframe-isolated extensions render without the host stylesheet. `formatTimestamp`, `className`, and `style` props for theming.
- **`RealtimeClient`.** One multiplexed WebSocket per `FastYokeProvider` mount, routing `kind`-tagged envelopes (`transition` / `entity_mutation`) to subscribers. Exponential reconnect (1s → 30s cap, reset on open). Consumes the backend's broadcaster — the same socket carries both FSM transitions and entity CRUD events. `RealtimeEvent`, `TransitionRealtimeEvent`, `EntityMutationRealtimeEvent`, `WebSocketLike`, `SocketFactory`, and `RealtimeClientOptions` are exported for consumers that want to wire the client up outside the provider.
- **Realtime-aware hooks.** `useEntities` / `useEntity` / `useJobs` / `useJob` / `useJobHistory` all accept an optional `RealtimeOptions = { realtime?: boolean }` (default `true`). When enabled, the hook subscribes to the provider's shared socket and refetches on matching events — `useEntity(kind, id)` filters by `entity_name` + `record_id`; `useJob(id)` by `job_id`; `useEntities(kind)` by `entity_name`; `useJobs()` fires on any transition. Pass `{ realtime: false }` to opt out per call site.
- **`unwrapNoContent(res)`** helper in `client/core.ts` for endpoints that return 204 — the existing `unwrapJson` chokes on empty bodies.

### Changed

- **`FastYokeProvider` props:** two new optional knobs. `realtime?: boolean` (default `true`) disables the shared WebSocket for SSR / test hosts that don't want a live connection. `socketFactory?: (url: string) => WebSocket` overrides the WebSocket constructor — tests inject a controllable fake; production leaves it unset.
- **Context value:** `FastYokeContextValue` gains `realtime: RealtimeClient | null`. `null` when the provider is in opt-out mode; otherwise the shared client. Existing consumers that only destructure `{ schemas, jobs, entities, ... }` are unaffected.

### Notes

- `useUpdateEntity` delegates to the existing `EntitiesClient.patch` method (the underlying client method name did not change, to avoid a breaking rename for `^0.1.x` pinned extensions). `useJobHistory` delegates to `JobsClient.history`. Hook names favor readability; client method names favor stability.
- Schemas have no backend broadcast today, so `useSchemas` / `useSchema` / `useActiveSchemas` have no realtime behavior and no `RealtimeOptions` argument. Admin-authored schema edits are rare and one-way; polling via `refetch()` is sufficient.
- One WebSocket per `FastYokeProvider` instance means N sockets across tabs/devices per session. Scale concern materializes around 1k concurrent users per tenant; today's deployments handle that fine.

## [0.1.3] — 2026-04-16

### Added

- `ExtensionsClient.activate(id)` — re-enable a previously-deactivated extension row, or roll back to an older version. Any currently-active version of the same extension is deactivated in the same transaction on the server, so the "one active version per tenant" invariant holds.

<!-- Accumulate entries here while working on the next release. Move them to a dated, versioned section on publish. -->

## [0.1.2] — 2026-04-16

### Changed

- Publish pipeline migrated to GitHub Actions. Tag push (`sdk-v*`) triggers build + public-mirror sync + `npm publish`. See `RELEASING.md` in the source repo for the full flow.

### Fixed

- `npm run dev` no longer fails under Node 20 in Docker with "This file is in /public and will be copied as-is during build" / "The entry point 'react' cannot be marked as external". The host-side plugin that rewrote bare `react` / `@fastyoke/sdk` imports to `/shared/*.mjs` now runs only during `vite build`; dev mode falls back to vite's native dep handling. Consumer-facing behaviour unchanged.

### Notes

- The `publishConfig.provenance` flag has been removed. npm requires a public GitHub Actions source repo to attach provenance attestations; this package is currently built from a private monorepo. No functional impact on consumers — install and usage are identical.
- **Dev-mode caveat re-documented:** extensions loaded under `vite serve` see a different React / SDK module instance than the host. Hook-based integration testing of extensions should run against `npm run build && npm run preview`. Production builds are unaffected.

## [0.1.1] — 2026-04-16

### Changed

- `package.json` `repository`, `homepage`, and `bugs` URLs now point at the public mirror [`versacomp/fastyoke-sdk`](https://github.com/versacomp/fastyoke-sdk). The `0.1.0` links pointed at a private repo and 404'd for anyone without access.
- `README.md` reference-extension link is now relative so it works in both the npm page and a GitHub browse.

## [0.1.0] — 2026-04-16

Initial public release.

### Added

- Typed API clients: `SchemasClient`, `JobsClient`, `EntitiesClient`, `PagesClient`, `FilesClient`, `ExtensionsClient`. Each covers the mutating + reading endpoints its resource exposes.
- `ApiError` class carrying status + body so consumers can branch on server errors.
- React context + hook: `<FastYokeProvider>` and `useFastYoke()`. Host mounts the provider; extensions consume.
- Extension primitives: `ExtensionBlockProps`, `ExtensionPageProps`, `ExtensionManifest` types. These are the prop contract any extension component must satisfy.
- `<ExtensionProvider>`, `<ExtensionErrorBoundary>`, `useExtensionRegistry()`. Loader + registry that `import()`s tenant-uploaded bundles and hands them a scoped `FastYokeProvider` whose fetcher carries the extension's minted JWT.
- Zod schemas mirroring every wire DTO: `SchemaResponseZ`, `JobResponseZ`, `EntityResponseZ`, `PageResponseZ`, `ExtensionManifestZ`, etc.
- `FileRef` type with `isFileRef` / `extractFileId` helpers for the discriminator convention FastYoke uses inside `data_payload`.
