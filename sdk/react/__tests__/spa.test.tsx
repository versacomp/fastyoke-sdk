/**
 * Single-page app pages: `useSpaRoute` reads the mount's contract,
 * `SpaRouterSync` carries navigations both ways without owning state, and
 * `useLeaveGuard` registers with the shell while dirty.
 */
import { act, render, renderHook, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { ExtensionPageProps } from '../ExtensionRegistry';
import { ExtensionPageProvider, LeaveGuardContext, SpaRouterSync, useLeaveGuard, useSpaRoute } from '../spa';

function contract(subpath: string, navigate = vi.fn()): ExtensionPageProps {
  return { path: '/console', base: '/workspace/app/dispatch/console', subpath, navigate };
}

describe('useSpaRoute', () => {
  it('reads base, subpath and navigate from the mount', () => {
    const value = contract('run/abc');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ExtensionPageProvider value={value}>{children}</ExtensionPageProvider>
    );
    const { result } = renderHook(() => useSpaRoute(), { wrapper });
    expect(result.current.base).toBe('/workspace/app/dispatch/console');
    expect(result.current.subpath).toBe('run/abc');
    result.current.navigate('run/x', { replace: true });
    expect(value.navigate).toHaveBeenCalledWith('run/x', { replace: true });
  });

  it('is a root with an inert navigate outside a mount', () => {
    const { result } = renderHook(() => useSpaRoute());
    expect(result.current.subpath).toBe('');
    expect(result.current.base).toBe('');
    expect(() => result.current.navigate('x')).not.toThrow();
  });
});

function Screen() {
  const location = useLocation();
  return (
    <div>
      <span data-testid="where">{location.pathname}</span>
      <Link to="/run/x">go</Link>
    </div>
  );
}

function Harness({ initial, navigate }: { initial: string; navigate: (to: string) => void }) {
  const [subpath, setSubpath] = useState(initial);
  const value: ExtensionPageProps = {
    path: '/console',
    base: '/b',
    subpath,
    navigate: (to) => {
      navigate(to);
      setSubpath(to);
    },
  };
  return (
    <ExtensionPageProvider value={value}>
      <button type="button" onClick={() => setSubpath('run/back')}>
        back
      </button>
      <Synced />
    </ExtensionPageProvider>
  );
}

function Synced() {
  const route = useSpaRoute();
  return (
    <MemoryRouter initialEntries={[`/${route.subpath}`]}>
      <SpaRouterSync route={route} />
      <Routes>
        <Route path="*" element={<Screen />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('SpaRouterSync', () => {
  it('forwards an in-memory navigation to the mount, and a subpath change into memory', () => {
    const navigate = vi.fn();
    render(<Harness initial="run/abc" navigate={navigate} />);
    expect(screen.getByTestId('where').textContent).toBe('/run/abc');
    act(() => {
      screen.getByText('go').click();
    });
    expect(navigate).toHaveBeenCalledWith('run/x');
    expect(screen.getByTestId('where').textContent).toBe('/run/x');
    act(() => {
      screen.getByText('back').click();
    });
    expect(screen.getByTestId('where').textContent).toBe('/run/back');
    // The change carried in is not carried back out.
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});

describe('useLeaveGuard', () => {
  it('tells the shell while dirty and clears on unmount', () => {
    const setDirty = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <LeaveGuardContext.Provider value={{ setDirty }}>{children}</LeaveGuardContext.Provider>
    );
    const { rerender, unmount } = renderHook(({ dirty }) => useLeaveGuard(dirty), {
      wrapper,
      initialProps: { dirty: true },
    });
    expect(setDirty).toHaveBeenLastCalledWith(true);
    rerender({ dirty: false });
    expect(setDirty).toHaveBeenLastCalledWith(false);
    rerender({ dirty: true });
    unmount();
    expect(setDirty).toHaveBeenLastCalledWith(false);
  });
});
