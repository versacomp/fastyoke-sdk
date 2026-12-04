/**
 * The signed-in user's permissions, for a component that shows or hides a
 * control by role (the way the host's own blocks do). Reads
 * `GET /api/v1/me/permissions` through the provider's fetcher; the route is
 * ungated, so any grant reaches it, and the token a component carries is
 * minted from the user's own session, so the list is that user's.
 *
 * This is presentation only. The server enforces every permission on the
 * route that acts; hiding a button never replaces that check.
 */
import { useCallback, useEffect, useState } from 'react';

import { useFastYoke } from './context';

export interface PermissionsResult {
  /** The user's permission names; empty while loading or on error. */
  permissions: readonly string[];
  /** Whether the user holds `permission`. `false` while loading. */
  has: (permission: string) => boolean;
  loading: boolean;
  error: Error | null;
}

interface Settled {
  permissions: readonly string[];
  error: Error | null;
}

export function usePermissions(): PermissionsResult {
  const { fetcher, baseUrl } = useFastYoke();
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetcher(`${baseUrl ?? ''}/api/v1/me/permissions`, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`permissions ${r.status}`);
        const body: unknown = await r.json();
        const list = Array.isArray(body) ? body.filter((p): p is string => typeof p === 'string') : [];
        if (!ctrl.signal.aborted) setSettled({ permissions: list, error: null });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setSettled({ permissions: [], error: e instanceof Error ? e : new Error(String(e)) });
      });
    return () => ctrl.abort();
  }, [fetcher, baseUrl]);

  const permissions = settled?.permissions ?? [];
  const has = useCallback((permission: string) => permissions.includes(permission), [permissions]);
  return { permissions, has, loading: settled === null, error: settled?.error ?? null };
}
