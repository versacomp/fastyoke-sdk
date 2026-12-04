import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  BridgesClient,
  ConversionsClient,
  GatewayClient,
  LineItemsClient,
  NotesClient,
  NotificationsClient,
  PaymentsClient,
  EntitiesClient,
  ExtensionsClient,
  FilesClient,
  JobsClient,
  PagesClient,
  SchemasClient,
  RealtimeClient,
  type ClientConfig,
  type Fetcher,
  type SocketFactory,
} from '@fastyoke/sdk-core';

/**
 * Everything an extension or host feature needs to interact with the
 * FastYoke API. Clients are memoized against the transport inputs so
 * consumers can safely destructure them as dependencies.
 */
/**
 * Thrown by a write or workflow hook at call time when the component's
 * `using sdk` grant excludes it (component design §5, R-C6). The minted
 * token is the enforcement; this is the developer-facing message.
 */
export class NoGrant extends Error {
  readonly hook: string;
  readonly needs: string;
  constructor(hook: string, needs: string) {
    super(`${hook} needs \`using sdk ${needs}\` on the component`);
    this.name = 'NoGrant';
    this.hook = hook;
    this.needs = needs;
  }
}

/** The grant words a component may declare (`using sdk read, write, …`). */
export type GrantWord = 'read' | 'write' | 'fsm' | 'files' | 'forms';

/**
 * Whether `grant` admits `word`. `undefined` is the full client (a host
 * page or an uploaded extension); an empty array is a Yoke component with
 * no `using sdk` at all; every other word implies `read`.
 */
export function grantAllows(grant: readonly string[] | undefined, word: GrantWord): boolean {
  if (grant === undefined) return true;
  const words = grant.map((g) => (g.startsWith('sdk:') ? g.slice(4) : g));
  if (word === 'read') return words.length > 0;
  return words.includes(word);
}

export interface FastYokeContextValue {
  tenantId: string;
  /**
   * The `using sdk` grant the provider was mounted with, as manifest
   * words (`sdk:read`, …): `undefined` for the host and uploaded
   * extensions (no narrowing), `[]` for a component that declared none.
   */
  grant?: readonly string[];
  projectId: string | null;
  /** API base URL the provider was constructed with (used by nested
   *  providers, e.g. ExtensionRegistry, to inherit the host's origin). */
  baseUrl: string | undefined;
  /** The raw auth-aware fetch function injected by the host. */
  fetcher: Fetcher;
  schemas: SchemasClient;
  jobs: JobsClient;
  entities: EntitiesClient;
  pages: PagesClient;
  files: FilesClient;
  extensions: ExtensionsClient;
  /** Cross-app bridge surfaces (active surfaces + spawn). */
  bridges: BridgesClient;
  /** Sales conversion chain (for-entity resolver + run convert). */
  conversions: ConversionsClient;
  /** Product-referenced line items (config + add/update/remove). */
  lineItems: LineItemsClient;
  /** Order payments (config + history + record against the shared ledger). */
  payments: PaymentsClient;
  /** Entity and job notes (list, create, update, remove). */
  notes: NotesClient;
  /** In-app notifications (list, unread count, mark read). */
  notifications: NotificationsClient;
  /** Cloud-storage gateway (OneDrive/Dropbox connection + browse). */
  gateway: GatewayClient;
  /**
   * Shared multiplexed WebSocket. `null` when the
   * provider was constructed with `realtime={false}` (explicit opt-out
   * for tests or SSR-only consumers). Hooks that accept a `realtime`
   * option subscribe to this client; see `hooks.tsx`.
   */
  realtime: RealtimeClient | null;
}

const FastYokeContext = createContext<FastYokeContextValue | null>(null);

export interface FastYokeProviderProps {
  tenantId: string;
  projectId?: string | null;
  fetcher: Fetcher;
  baseUrl?: string;
  /**
   * Bearer JWT for the realtime WebSocket handshake. The backend derives
   * the tenant from its claims and refuses the upgrade without it. Pass
   * the same token the `fetcher` authenticates with.
   */
  token?: string | null;
  /**
   * Opt-out of realtime entirely for this provider. Default `true`.
   * When `false`, `realtime` on the context value is `null` and every
   * hook behaves as if `{ realtime: false }` were passed individually.
   */
  realtime?: boolean;
  /**
   * Optional override for `new WebSocket(url)`. Tests pass a
   * controllable fake here; production code leaves it unset.
   */
  socketFactory?: SocketFactory;
  /**
   * Narrow the client to a component's `using sdk` grant (the extension
   * registry sets this from the manifest entry). Omit for the full client.
   */
  grant?: readonly string[];
  children: ReactNode;
}

/**
 * Top-level provider. The host app mounts one of these near the root with
 * its auth-aware fetcher and the currently selected tenant/project.
 * Extensions mounted below the provider see the same API surface without
 * needing access to the host's zustand stores.
 */
export function FastYokeProvider({
  tenantId,
  projectId,
  fetcher,
  baseUrl,
  token,
  realtime = true,
  socketFactory,
  grant,
  children,
}: FastYokeProviderProps) {
  // Keep the RealtimeClient in component state so consumers re-render
  // once the socket is live. First render yields `null` (client not
  // constructed yet); `useEffect` below constructs, calls `setState`,
  // and the next render publishes it through the context value.
  // Downstream hooks gate their subscribe effect on the client being
  // non-null, so the momentary gap is harmless.
  const [realtimeClient, setRealtimeClient] =
    useState<RealtimeClient | null>(null);

  useEffect(() => {
    if (!realtime) {
      setRealtimeClient(null);
      return undefined;
    }
    const client = new RealtimeClient({ tenantId, baseUrl, token, socketFactory });
    setRealtimeClient(client);
    return () => {
      client.close();
    };
  }, [tenantId, baseUrl, token, realtime, socketFactory]);

  // Client instances are memoized independently of the realtime
  // client so that a `null → instance` transition on `realtimeClient`
  // (normal provider boot) does not rotate every client's identity.
  // Host code keyed off client identity (e.g. `useEffect(..., [schemasClient])`)
  // would otherwise double-fetch on every mount.
  const clients = useMemo(() => {
    const cfg: ClientConfig = {
      tenantId,
      projectId: projectId ?? null,
      fetcher,
      baseUrl,
    };
    return {
      schemas: new SchemasClient(cfg),
      jobs: new JobsClient(cfg),
      entities: new EntitiesClient(cfg),
      pages: new PagesClient(cfg),
      files: new FilesClient(cfg),
      extensions: new ExtensionsClient(cfg),
      bridges: new BridgesClient(cfg),
      conversions: new ConversionsClient(cfg),
      lineItems: new LineItemsClient(cfg),
      payments: new PaymentsClient(cfg),
      notes: new NotesClient(cfg),
      notifications: new NotificationsClient(cfg),
      gateway: new GatewayClient(cfg),
    };
  }, [tenantId, projectId, fetcher, baseUrl]);

  const value = useMemo<FastYokeContextValue>(
    () => ({
      tenantId,
      projectId: projectId ?? null,
      baseUrl,
      fetcher,
      ...clients,
      realtime: realtimeClient,
      ...(grant === undefined ? {} : { grant }),
    }),
    [tenantId, projectId, baseUrl, fetcher, clients, realtimeClient, grant],
  );

  return (
    <FastYokeContext.Provider value={value}>
      {children}
    </FastYokeContext.Provider>
  );
}

/**
 * The context, refusing a component whose grant excludes `word`: a hook
 * that writes calls this with `'write'`, a workflow hook with `'fsm'`.
 * The check happens when the action runs, so mounting a component with
 * an unused hook is fine; calling it is not.
 */
export function requireGrant(ctx: FastYokeContextValue, hook: string, word: GrantWord): void {
  if (!grantAllows(ctx.grant, word)) throw new NoGrant(hook, word);
}

export function useFastYoke(): FastYokeContextValue {
  const v = useContext(FastYokeContext);
  if (!v) {
    throw new Error(
      '@fastyoke/sdk: useFastYoke() must be used inside <FastYokeProvider>.',
    );
  }
  return v;
}
