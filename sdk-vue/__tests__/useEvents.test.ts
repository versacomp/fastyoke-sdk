import { describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { RealtimeEvent, RealtimeListener } from '@fastyoke/sdk-core';
import { useEvents } from '../src/composables/useEvents';
import { makeStubClient, mountWithPlugin } from './helpers';

function mkTransition(jobId: string): RealtimeEvent {
  return {
    kind: 'transition',
    tenant_id: 'tenant_1',
    job_id: jobId,
    schema_id: 'schema_1',
    event_type: 'ship',
    from_state: 'pending',
    to_state: 'shipped',
  };
}

function mkMutation(recordId: string): RealtimeEvent {
  return {
    kind: 'entity_mutation',
    tenant_id: 'tenant_1',
    entity_name: 'customer',
    record_id: recordId,
    op: 'update',
  };
}

describe('useEvents', () => {
  it('appends to the events ref as the multiplexer emits', async () => {
    const stub = makeStubClient();
    let captured: RealtimeListener | null = null;
    stub.realtime.subscribe = vi.fn((listener: RealtimeListener) => {
      captured = listener;
      return () => {};
    });

    const { result } = mountWithPlugin(() => useEvents(), { client: stub });
    await flushPromises();

    expect(result.events.value).toEqual([]);

    const a = mkTransition('job_1');
    const b = mkMutation('ent_1');
    captured!(a);
    captured!(b);
    await flushPromises();

    expect(result.events.value).toEqual([a, b]);
  });

  it('filters events when a predicate is supplied', async () => {
    const stub = makeStubClient();
    let captured: RealtimeListener | null = null;
    stub.realtime.subscribe = vi.fn((listener: RealtimeListener) => {
      captured = listener;
      return () => {};
    });

    const { result } = mountWithPlugin(
      () => useEvents((e) => e.kind === 'transition'),
      { client: stub },
    );
    await flushPromises();

    const t = mkTransition('job_1');
    captured!(t);
    captured!(mkMutation('ent_1'));
    await flushPromises();

    expect(result.events.value).toEqual([t]);
  });

  it('close() unsubscribes', async () => {
    const stub = makeStubClient();
    const unsub = vi.fn();
    stub.realtime.subscribe = vi.fn(() => unsub);

    const { result } = mountWithPlugin(() => useEvents(), { client: stub });
    await flushPromises();

    expect(stub.realtime.subscribe).toHaveBeenCalledTimes(1);
    result.close();
    expect(unsub).toHaveBeenCalledTimes(1);
  });
});
