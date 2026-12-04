import { ApiError, apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';
import {
  AccessLogRowZ,
  DriveEntryListZ,
  GatewayConnectionZ,
  SnapshotMetaZ,
  SweepReportZ,
  WatchEntryZ,
  type AccessLogRow,
  type DriveEntry,
  type GatewayConnection,
  type SnapshotMeta,
  type SweepReport,
  type WatchEntry,
} from '../types/gateway';
import { z } from 'zod';

/**
 * Storage providers the gateway can broker. The backend defaults an omitted
 * `?provider=` to `onedrive` for pre-multi-provider clients, but this SDK
 * always sends it explicitly so a tenant with several connected providers is
 * routed deterministically.
 */
export const GATEWAY_PROVIDERS = ['onedrive', 'dropbox'] as const;
export type GatewayProviderId = (typeof GATEWAY_PROVIDERS)[number];

export class GatewayClient {
  constructor(private readonly cfg: ClientConfig) {}

  /** The provider ids this client knows how to address. */
  providers(): readonly GatewayProviderId[] {
    return GATEWAY_PROVIDERS;
  }

  /**
   * Fetch the current cloud-storage connection state for the tenant on the
   * given provider. Returns `connected: false` when no OAuth token is stored.
   */
  async connection(provider: string): Promise<GatewayConnection> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/connection?${qs}`),
    );
    const raw = await unwrapJson<unknown>(res);
    return GatewayConnectionZ.parse(raw);
  }

  /**
   * List the contents of a drive folder (or the root when `folderId` is
   * omitted) for the given provider. Entries may be files or sub-folders
   * (`is_folder: true`).
   */
  async browse(provider: string, folderId?: string): Promise<DriveEntry[]> {
    const qs = buildQuery(this.cfg, { provider, folder: folderId });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/browse?${qs}`),
    );
    const raw = await unwrapJson<unknown>(res);
    return DriveEntryListZ.parse(raw);
  }

  /**
   * Begin an OAuth connect flow for the given provider. Returns the provider's
   * authorization URL; the caller is responsible for navigating (or opening a
   * popup) to it.
   */
  async connectUrl(provider: string): Promise<string> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/connect?${qs}`),
    );
    const json = await unwrapJson<{ url: string }>(res);
    return json.url;
  }

  /**
   * Revoke the stored OAuth token and disconnect the tenant's cloud-storage
   * account for the given provider. The backend responds with `{ ok: true }`.
   */
  async disconnect(provider: string): Promise<void> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/connection?${qs}`),
      { method: 'DELETE' },
    );
    await unwrapJson<{ ok: true }>(res);
  }

  /**
   * Fetch the access-log for this tenant (admin-only, Enterprise).
   * Mirrors `GET /api/v1/tenant/gateway/access-log`.
   */
  async accessLog(
    provider: string,
    opts?: {
      limit?: number;
      action?: string;
      actor?: string;
      since?: string;
    },
  ): Promise<AccessLogRow[]> {
    const qs = buildQuery(this.cfg, {
      provider,
      limit: opts?.limit != null ? String(opts.limit) : undefined,
      action: opts?.action,
      actor: opts?.actor,
      since: opts?.since,
    });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/access-log?${qs}`),
    );
    const raw = await unwrapJson<unknown>(res);
    return z.array(AccessLogRowZ).parse(raw);
  }

  /**
   * Fetch a drive item as a Blob for preview, carrying the JWT via the SDK
   * fetcher (unlike `previewUrl` which returns a plain URL string).
   * Typical usage: `URL.createObjectURL(blob)` → `<img src>` / `<iframe src>`;
   * remember to call `URL.revokeObjectURL` on unmount.
   */
  async previewBlob(provider: string, itemId: string): Promise<Blob> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/preview/${encodeURIComponent(itemId)}?${qs}`),
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(res.status, body.error ?? `HTTP ${res.status}`, body);
    }
    return res.blob();
  }

  /**
   * Fetch a drive item as a Blob for download, carrying the JWT via the SDK
   * fetcher (unlike `downloadUrl` which returns a plain URL string).
   * Typical usage: `URL.createObjectURL(blob)` → `<a href download>` click.
   */
  async downloadBlob(provider: string, itemId: string): Promise<Blob> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/download/${encodeURIComponent(itemId)}?${qs}`),
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(res.status, body.error ?? `HTTP ${res.status}`, body);
    }
    return res.blob();
  }

  // -------------------------------------------------------------------------
  // Root-folder restriction (admin)
  // -------------------------------------------------------------------------

  /**
   * Admin-only unrestricted folder picker — lists folders (no files) so an admin
   * can navigate the whole drive to choose a root. Unlike `browse`, this is NOT
   * confined by the configured root.
   */
  async folders(provider: string, parentId?: string): Promise<DriveEntry[]> {
    const qs = buildQuery(this.cfg, { provider, folder: parentId });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/folders?${qs}`),
    );
    const raw = await unwrapJson<unknown>(res);
    return DriveEntryListZ.parse(raw);
  }

  /** Set the gateway root folder for a provider (admin). */
  async setRoot(provider: string, folderId: string): Promise<void> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/root?${qs}`),
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, folder_id: folderId }),
      },
    );
    await unwrapJson<{ ok: true }>(res);
  }

  /** Clear the gateway root restriction (→ whole drive) for a provider (admin). */
  async clearRoot(provider: string): Promise<void> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/root?${qs}`),
      { method: 'DELETE' },
    );
    await unwrapJson<{ ok: true }>(res);
  }

  // -------------------------------------------------------------------------
  // Watch-list
  // -------------------------------------------------------------------------

  /** Fetch the tenant's current watch-list for the given provider. */
  async watch(provider: string): Promise<WatchEntry[]> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/watch?${qs}`),
    );
    const raw = await unwrapJson<unknown>(res);
    return z.array(WatchEntryZ).parse(raw);
  }

  /** Add a file or folder to the watch-list on the given provider. */
  async addWatch(
    provider: string,
    input: { kind: 'file' | 'folder'; item_id: string; item_path?: string },
  ): Promise<void> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/watch?${qs}`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    await unwrapJson<{ ok: true }>(res);
  }

  /** Remove an item from the watch-list by its provider item ID. */
  async removeWatch(provider: string, itemId: string): Promise<void> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/watch/${encodeURIComponent(itemId)}?${qs}`),
      { method: 'DELETE' },
    );
    await unwrapJson<{ ok: true }>(res);
  }

  // -------------------------------------------------------------------------
  // Scan
  // -------------------------------------------------------------------------

  /** Trigger an immediate version-capture sweep for all watched items on the provider. */
  async scanNow(provider: string): Promise<SweepReport> {
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/scan?${qs}`),
      { method: 'POST' },
    );
    const raw = await unwrapJson<unknown>(res);
    return SweepReportZ.parse(raw);
  }

  // -------------------------------------------------------------------------
  // Version history
  // -------------------------------------------------------------------------

  /** List all captured version snapshots for a watched item on the provider. */
  async versions(provider: string, itemId: string): Promise<SnapshotMeta[]> {
    const enc = encodeURIComponent(itemId);
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/versions/${enc}?${qs}`),
    );
    const raw = await unwrapJson<unknown>(res);
    return z.array(SnapshotMetaZ).parse(raw);
  }

  /**
   * Fetch the text content of a specific version snapshot.
   * Throws (404 surfaced via unwrapJson) if the snapshot is binary or absent.
   */
  async versionText(provider: string, itemId: string, seq: number): Promise<string> {
    const enc = encodeURIComponent(itemId);
    const qs = buildQuery(this.cfg, { provider });
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/gateway/versions/${enc}/${seq}/text?${qs}`),
    );
    const json = await unwrapJson<{ text: string }>(res);
    return json.text as string;
  }
}
