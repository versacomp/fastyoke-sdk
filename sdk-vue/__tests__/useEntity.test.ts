import { describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { RealtimeListener } from '@fastyoke/sdk-core';
import { useEntity } from '../src/composables/useEntity';
import { fakeEntity, makeStubClient, mountWithPlugin } from './helpers';

describe('useEntity', () => {
  it('fetches the entity on mount and populates the data ref', async () => {
    const stub = makeStubClient();
    const entity = fakeEntity({ id: 'ent_42' });
    stub.entities.get = vi.fn().mockResolvedValue(entity);

    const { result } = mountWithPlugin(() => useEntity('customer', 'ent_42'), {
      client: stub,
    });
    await flushPromises();

    expect(stub.entities.get).toHaveBeenCalledWith('customer', 'ent_42');
    expect(result.data.value).toEqual(entity);
    expect(result.error.value).toBeNull();
    expect(result.isLoading.value).toBe(false);
  });

  it('sets the error ref when the fetch rejects', async () => {
    const stub = makeStubClient();
    stub.entities.get = vi.fn().mockRejectedValue(new Error('not found'));

    const { result } = mountWithPlugin(() => useEntity('customer', 'ent_42'), {
      client: stub,
    });
    await flushPromises();

    expect(result.data.value).toBeNull();
    expect(result.error.value).toEqual(new Error('not found'));
    expect(result.isLoading.value).toBe(false);
  });

  it('refresh() re-fetches the entity', async () => {
    const stub = makeStubClient();
    const first = fakeEntity({ id: 'ent_42' });
    const second = fakeEntity({ id: 'ent_42' });
    const get = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    stub.entities.get = get;

    const { result } = mountWithPlugin(() => useEntity('customer', 'ent_42'), {
      client: stub,
    });
    await flushPromises();
    expect(result.data.value).toEqual(first);

    await result.refresh();
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.data.value).toEqual(second);
  });

  it('subscribes to realtime and refreshes on matching entity_mutation event', async () => {
    const stub = makeStubClient();
    stub.entities.get = vi.fn().mockResolvedValue(fakeEntity({ id: 'ent_42' }));
    let captured: RealtimeListener | null = null;
    stub.realtime.subscribe = vi.fn((listener: RealtimeListener) => {
      captured = listener;
      return () => {};
    });

    mountWithPlugin(() => useEntity('customer', 'ent_42'), { client: stub });
    await flushPromises();
    expect(stub.realtime.subscribe).toHaveBeenCalledTimes(1);
    expect(stub.entities.get).toHaveBeenCalledTimes(1);

    // Matching event — same entity_name + record_id → refetch fires.
    captured!({
      kind: 'entity_mutation',
      tenant_id: 'tenant_1',
      entity_name: 'customer',
      record_id: 'ent_42',
      op: 'update',
    });
    await flushPromises();
    expect(stub.entities.get).toHaveBeenCalledTimes(2);

    // Non-matching record_id — no refetch.
    captured!({
      kind: 'entity_mutation',
      tenant_id: 'tenant_1',
      entity_name: 'customer',
      record_id: 'ent_999',
      op: 'update',
    });
    await flushPromises();
    expect(stub.entities.get).toHaveBeenCalledTimes(2);
  });

  it('does NOT subscribe when live: false', async () => {
    const stub = makeStubClient();
    stub.entities.get = vi.fn().mockResolvedValue(fakeEntity({ id: 'ent_42' }));
    stub.realtime.subscribe = vi.fn(() => () => {});

    mountWithPlugin(
      () => useEntity('customer', 'ent_42', { live: false }),
      { client: stub },
    );
    await flushPromises();

    expect(stub.entities.get).toHaveBeenCalledTimes(1);
    expect(stub.realtime.subscribe).not.toHaveBeenCalled();
  });
});
