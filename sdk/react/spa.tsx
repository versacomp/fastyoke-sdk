/**
 * Single-page app pages: the URL contract a mounted page receives
 * (`base`, `subpath`, `navigate`) delivered through context so any depth
 * of the page's tree can route without prop drilling, a sync component
 * for `react-router` users, and a leave guard for the state a page holds
 * that a block page never had.
 *
 * The host does not impose a router. `useSpaRoute` is the whole contract;
 * `SpaRouterSync` is a convenience for a `<MemoryRouter>` and holds no
 * state of its own — it forwards, it does not own.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import type { ExtensionPageProps } from './ExtensionRegistry';

/** What `useSpaRoute` returns: the mount's URL contract plus the query. */
export interface SpaRoute {
  /** The browser path the page is mounted under. */
  base: string;
  /** The remainder under `base`, no leading slash; `""` at the root. */
  subpath: string;
  /** The current query string, parsed. */
  search: URLSearchParams;
  /** Navigate within the page (relative to `base`). */
  navigate: (to: string, opts?: { replace?: boolean }) => void;
}

const ExtensionPageContext = createContext<ExtensionPageProps | null>(null);
ExtensionPageContext.displayName = 'ExtensionPageContext';

/** Provided by the host around a mounted page; pages read it with `useSpaRoute`. */
export function ExtensionPageProvider({
  value,
  children,
}: {
  value: ExtensionPageProps;
  children: ReactNode;
}): JSX.Element {
  return <ExtensionPageContext.Provider value={value}>{children}</ExtensionPageContext.Provider>;
}

/** Strip one leading slash: the contract's `subpath` and `to` carry none. */
function trimSlash(path: string): string {
  return path.replace(/^\/+/, '');
}

/**
 * The page's URL contract. Outside a mounted page (a harness, a preview
 * without a route) it is a root with a `navigate` that does nothing, so a
 * page renders instead of throwing.
 */
export function useSpaRoute(): SpaRoute {
  const ctx = useContext(ExtensionPageContext);
  const search = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);
  const noop = useCallback(() => {}, []);
  return useMemo(
    () => ({
      base: ctx?.base ?? '',
      subpath: trimSlash(ctx?.subpath ?? ''),
      search,
      navigate: ctx?.navigate ?? noop,
    }),
    [ctx, search, noop],
  );
}

/**
 * Keep a `react-router` memory router in step with the mount's URL
 * contract. Render it once inside the page's `<MemoryRouter
 * initialEntries={[\`/\${route.subpath}\`]}>`:
 *
 * - an in-memory navigation (a `<Link>`, `useNavigate()`) is forwarded to
 *   `route.navigate`, so the browser URL follows under `base`;
 * - a `subpath` change from outside (browser back/forward, a sidebar
 *   link) is pushed into the memory history.
 *
 * It renders nothing and keeps no state: the two histories are the
 * state, this only carries changes across.
 */
export function SpaRouterSync({ route }: { route: SpaRoute }): null {
  const location = useLocation();
  const memoryNavigate = useNavigate();
  const memoryPath = trimSlash(location.pathname) + location.search;
  // The last value carried across in either direction, so a change we
  // caused is not carried back.
  const carried = useRef<string>(route.subpath);

  useEffect(() => {
    if (memoryPath === carried.current) return;
    carried.current = memoryPath;
    route.navigate(memoryPath);
  }, [memoryPath, route]);

  useEffect(() => {
    if (route.subpath === carried.current) return;
    carried.current = route.subpath;
    memoryNavigate(`/${route.subpath}`);
  }, [route.subpath, memoryNavigate]);

  return null;
}

/** What the host shell provides so a page can ask it to confirm leaving. */
export interface LeaveGuardValue {
  /** Mark this page dirty (true) or clean (false). */
  setDirty: (dirty: boolean) => void;
}

export const LeaveGuardContext = createContext<LeaveGuardValue | null>(null);
LeaveGuardContext.displayName = 'LeaveGuardContext';

/**
 * While `dirty`, a browser unload asks for confirmation and the host shell
 * (when it provides `LeaveGuardContext`) confirms before its own
 * navigation leaves the page. Cleared on unmount.
 */
export function useLeaveGuard(dirty: boolean): void {
  const shell = useContext(LeaveGuardContext);
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Chrome requires returnValue to be set for the prompt to show.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
  useEffect(() => {
    if (!shell) return undefined;
    shell.setDirty(dirty);
    return () => shell.setDirty(false);
  }, [shell, dirty]);
}
