import { defineComponent, h } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import type {
  FastYokeClient,
  EntityResponse,
  JobResponse,
} from '@fastyoke/sdk-core';
import { FastYokePlugin } from '../src/plugin';

/**
 * Build a stub FastYokeClient where every method on every sub-client
 * is a vitest mock returning `undefined` by default. Tests override
 * specific methods per-case via `client.entities.get = vi.fn().mockResolvedValue(...)`.
 *
 * The `realtime` shape mirrors the real `RealtimeClient` public surface:
 * `subscribe(listener)` returns an unsubscribe fn, and `close()` tears
 * the socket down. See `frontend/sdk-core/src/client/realtime.ts`.
 */
export function makeStubClient(): FastYokeClient {
  const noop = () => Promise.resolve(undefined);
  return {
    entities: {
      list: noop,
      get: noop,
      create: noop,
      update: noop,
      delete: noop,
    } as unknown as FastYokeClient['entities'],
    jobs: {
      list: noop,
      get: noop,
      create: noop,
      transition: noop,
      cancel: noop,
      history: noop,
      audit: noop,
    } as unknown as FastYokeClient['jobs'],
    schemas: {
      list: noop,
      get: noop,
      active: noop,
    } as unknown as FastYokeClient['schemas'],
    pages: { get: noop } as unknown as FastYokeClient['pages'],
    files: { upload: noop, get: noop } as unknown as FastYokeClient['files'],
    extensions: { list: noop } as unknown as FastYokeClient['extensions'],
    realtime: {
      subscribe: () => () => {},
      close: () => {},
    } as unknown as FastYokeClient['realtime'],
  };
}

/**
 * Mount a setup-function component with the FastYokePlugin pre-installed.
 * Returns `{ wrapper, client, result }`. The returned client is the stub
 * so tests can override per-call.
 */
export function mountWithPlugin<T>(
  setup: () => T,
  options: { client?: FastYokeClient; ssrSafeRealtime?: boolean } = {},
): { wrapper: VueWrapper; client: FastYokeClient; result: T } {
  const client = options.client ?? makeStubClient();
  let captured: T;
  const Comp = defineComponent({
    setup() {
      captured = setup();
      return () => h('div');
    },
  });
  const wrapper = mount(Comp, {
    global: {
      plugins: [[FastYokePlugin, { client, ssrSafeRealtime: options.ssrSafeRealtime ?? true }]],
    },
  });
  return { wrapper, client, result: captured! };
}

/**
 * Build a minimal EntityResponse fixture. Tests override specific fields.
 * Field names match sdk-core/src/types/common.ts:EntityResponseZ exactly —
 * use `entity_name` (not `entity_type`) and `data_payload` (not `fields`).
 */
export function fakeEntity(over: Partial<EntityResponse> = {}): EntityResponse {
  return {
    id: 'ent_1',
    tenant_id: 'tenant_1',
    entity_name: 'customer',
    data_payload: { name: 'Sample' },
    created_at: '2026-05-13T00:00:00Z',
    updated_at: '2026-05-13T00:00:00Z',
    ...over,
  };
}

export function fakeJob(over: Partial<JobResponse> = {}): JobResponse {
  return {
    id: 'job_1',
    tenant_id: 'tenant_1',
    schema_id: 'schema_shipment',
    schema_name: 'shipment',
    current_state: 'pending',
    updated_at: '2026-05-13T00:00:00Z',
    ...over,
  };
}
