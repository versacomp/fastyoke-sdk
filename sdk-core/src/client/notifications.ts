import { apiUrl, buildQuery, unwrapJson, type ClientConfig } from './core';
import { NotificationListZ, type Notification } from '../types/notifications';

export class NotificationsClient {
  constructor(private readonly cfg: ClientConfig) {}

  /**
   * List notifications for the authenticated user, scoped to their tenant.
   * Pass `unread: true` to fetch only unread; `limit` caps the result set.
   */
  async list(opts?: { unread?: boolean; limit?: number }): Promise<Notification[]> {
    const base: Record<string, string> = {};
    if (opts?.unread !== undefined) base['unread'] = String(opts.unread);
    if (opts?.limit !== undefined) base['limit'] = String(opts.limit);
    const qs = buildQuery(this.cfg, base);
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notifications?${qs}`),
    );
    const raw = await unwrapJson<Notification[]>(res);
    return NotificationListZ.parse(raw);
  }

  /** Return the count of unread notifications for the authenticated user. */
  async unreadCount(): Promise<number> {
    const qs = buildQuery(this.cfg);
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notifications/unread-count?${qs}`),
    );
    const json = await unwrapJson<{ unread: number }>(res);
    return json.unread;
  }

  /**
   * Mark notifications as read.
   * Pass `{ ids: [...] }` to mark specific notifications, or `{ all: true }`
   * to mark everything for the authenticated user.
   */
  async markRead(input: { ids?: string[]; all?: boolean }): Promise<{ ok: true }> {
    const res = await this.cfg.fetcher(
      apiUrl(this.cfg, `/api/v1/tenant/notifications/mark-read`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    return unwrapJson<{ ok: true }>(res);
  }
}
