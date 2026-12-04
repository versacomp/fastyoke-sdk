/**
 * Grant-narrowed clients (component design §5, R-C6): a component whose
 * manifest entry carries `grant` gets a provider that refuses the hooks
 * the grant excludes, at call time; a provider without a grant is the
 * full client, and `useProps` delivers what the host resolved.
 */
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';

import { FastYokeProvider, grantAllows, NoGrant } from '../context';
import { useCreateEntity, useTransitionJob, useUpdateEntity } from '../hooks';
import { ExtensionPropsProvider, useProps, usePropsRecord } from '../props';

const fetcher = async () => new Response(JSON.stringify({ id: 'e1', entity_name: 'Lead', tenant_id: 't', data_payload: {}, created_at: '', updated_at: '' }), { status: 200, headers: { 'Content-Type': 'application/json' } });

function wrapper(grant?: readonly string[]) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <FastYokeProvider tenantId="t" fetcher={fetcher} realtime={false} grant={grant}>
        {children}
      </FastYokeProvider>
    );
  };
}

describe('grant narrowing', () => {
  it('grantAllows: undefined is everything, empty is nothing, every word implies read', () => {
    expect(grantAllows(undefined, 'fsm')).toBe(true);
    expect(grantAllows([], 'read')).toBe(false);
    expect(grantAllows(['sdk:read'], 'read')).toBe(true);
    expect(grantAllows(['sdk:read'], 'write')).toBe(false);
    expect(grantAllows(['sdk:write'], 'read')).toBe(true);
    expect(grantAllows(['sdk:write', 'sdk:fsm'], 'fsm')).toBe(true);
    expect(grantAllows(['write'], 'write')).toBe(true);
  });

  it('a read component calling useUpdateEntity throws NoGrant at call time', async () => {
    const { result } = renderHook(() => useUpdateEntity(), { wrapper: wrapper(['sdk:read']) });
    await expect(result.current.updateEntity({ kind: 'Lead', id: 'e1', dataPayload: {} })).rejects.toBeInstanceOf(NoGrant);
    await expect(result.current.updateEntity({ kind: 'Lead', id: 'e1', dataPayload: {} })).rejects.toThrow('useUpdateEntity needs `using sdk write`');
  });

  it('a write, fsm component writes and transitions; a host provider is unrestricted', async () => {
    const granted = renderHook(() => ({ create: useCreateEntity(), fire: useTransitionJob() }), { wrapper: wrapper(['sdk:write', 'sdk:fsm']) });
    await expect(granted.result.current.create.createEntity({ kind: 'Lead', dataPayload: {} })).resolves.toMatchObject({ id: 'e1' });
    await expect(granted.result.current.fire.transitionJob({ id: 'j', input: { eventType: 'go' } })).resolves.toBeTruthy();
    const host = renderHook(() => useCreateEntity(), { wrapper: wrapper() });
    await expect(host.result.current.createEntity({ kind: 'Lead', dataPayload: {} })).resolves.toMatchObject({ id: 'e1' });
  });

  it('a component with no grant at all cannot read either', async () => {
    const { result } = renderHook(() => useCreateEntity(), { wrapper: wrapper([]) });
    await expect(result.current.createEntity({ kind: 'Lead', dataPayload: {} })).rejects.toBeInstanceOf(NoGrant);
  });

  it('useProps reads the resolved config and the record the host provided', () => {
    const record = { id: 'r1', entity_name: 'Order', data_payload: { total: 3 }, current_state: 'Open' };
    const config = { order: record, terminal: 'front', mode: 'compact' };
    const { result } = renderHook(() => ({ props: useProps<{ terminal: string }>(), record: usePropsRecord() }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <ExtensionPropsProvider config={config} record={record}>{children}</ExtensionPropsProvider>
      ),
    });
    expect(result.current.props.terminal).toBe('front');
    expect(result.current.record?.current_state).toBe('Open');
    const bare = renderHook(() => useProps());
    expect(bare.result.current).toEqual({});
  });
});
