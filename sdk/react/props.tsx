/**
 * Props at the boundary of a Yoke component (component design §7): the
 * host resolves the `use` arguments — a `{"Param": "this"}` reference to
 * the page's record, a `{"Param": "<var>"}` to the enclosing `each` row —
 * before the component renders, and hands them over as `config` plus
 * `record`. `useProps<P>()` reads them as the typed `Props` the generated
 * `.props.d.ts` describes; an entity-typed prop arrives as the row shape
 * `{ id, data_payload, current_state? }`, never as an id to refetch.
 */
import { createContext, useContext, type ReactNode } from 'react';

/** A record as a component receives it. */
export interface PropRecord {
  id: string;
  entity_name?: string;
  data_payload: Record<string, unknown>;
  current_state?: string;
}

export interface ExtensionPropsValue {
  /** The resolved `use` arguments by prop name. */
  config: Record<string, unknown>;
  /** The page's record, when an argument was `this`. */
  record: PropRecord | null;
}

const ExtensionPropsContext = createContext<ExtensionPropsValue | null>(null);

/** Set by the host around every mounted component. */
export function ExtensionPropsProvider({
  config,
  record,
  children,
}: ExtensionPropsValue & { children: ReactNode }): JSX.Element {
  return (
    <ExtensionPropsContext.Provider value={{ config, record }}>{children}</ExtensionPropsContext.Provider>
  );
}

/**
 * The component's props: the resolved `use` arguments, typed by the
 * caller. Outside a host mount (a test, a story) it returns an empty
 * object, so a component can render its empty state.
 */
export function useProps<P extends object = Record<string, unknown>>(): P {
  const value = useContext(ExtensionPropsContext);
  return (value?.config ?? {}) as P;
}

/** The page's record a `this` argument delivered, or `null`. */
export function usePropsRecord(): PropRecord | null {
  return useContext(ExtensionPropsContext)?.record ?? null;
}
