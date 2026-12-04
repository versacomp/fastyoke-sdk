/**
 * `usePermissions`: a component reads the user's permissions through the
 * provider's fetcher (the ungated `/me/permissions` route) and hides a
 * control the way the host's blocks do.
 */
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FastYokeProvider } from '../context';
import { usePermissions } from '../permissions';

function wrapper(fetcher: (input: RequestInfo | URL) => Promise<Response>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <FastYokeProvider tenantId="t" fetcher={fetcher} realtime={false} grant={['sdk:read']}>
        {children}
      </FastYokeProvider>
    );
  };
}

describe('usePermissions', () => {
  it('reads /me/permissions and answers has()', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify(['compliance.read', 'compliance.verify']), { status: 200 }));
    const { result } = renderHook(() => usePermissions(), { wrapper: wrapper(fetcher) });
    expect(result.current.loading).toBe(true);
    expect(result.current.has('compliance.verify')).toBe(false);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.has('compliance.verify')).toBe(true);
    expect(result.current.has('apps.install')).toBe(false);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe('/api/v1/me/permissions');
  });

  it('a failed read grants nothing and reports the error', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL) => new Response('{}', { status: 500 }));
    const { result } = renderHook(() => usePermissions(), { wrapper: wrapper(fetcher) });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.permissions).toEqual([]);
    expect(result.current.error?.message).toBe('permissions 500');
  });
});
