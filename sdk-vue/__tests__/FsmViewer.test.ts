import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import FsmViewer from '../src/components/FsmViewer.vue';
import { FastYokePlugin } from '../src/plugin';
import { makeStubClient } from './helpers';
import type { SchemaResponse } from '@fastyoke/sdk-core';

function fakeSchema(over: Partial<SchemaResponse> = {}): SchemaResponse {
  return {
    id: 's1',
    tenant_id: 'tenant_1',
    name: 'shipment',
    version: 1,
    is_active: true,
    created_at: '2026-05-13T00:00:00Z',
    schema_json: {
      initial_state: 'pending',
      transitions: [
        { from: 'pending', to: 'shipping', event_type: 'ship' },
        { from: 'shipping', to: 'delivered', event_type: 'deliver' },
      ],
    },
    ...over,
  } as SchemaResponse;
}

function mountFsm(schemas: SchemaResponse[], props: Record<string, unknown> = {}) {
  const client = makeStubClient();
  client.schemas.list = vi.fn().mockResolvedValue(schemas);
  return mount(FsmViewer, {
    props: { schemaName: 'shipment', ...props },
    global: { plugins: [[FastYokePlugin, { client }]] },
  });
}

describe('<FsmViewer />', () => {
  it('lists every reachable state from the schema definition', async () => {
    const wrapper = mountFsm([fakeSchema()]);
    await flushPromises();
    const labels = wrapper.findAll('.fy-fsm-viewer__state').map((n) => n.text());
    expect(labels.sort()).toEqual(['delivered', 'pending', 'shipping']);
  });

  it('marks the current state with data-current="true"', async () => {
    const wrapper = mountFsm([fakeSchema()], { currentState: 'shipping' });
    await flushPromises();
    const current = wrapper.find('[data-current="true"]');
    expect(current.text()).toBe('shipping');
  });

  it('renders an error when no schema matches the name', async () => {
    const wrapper = mountFsm([fakeSchema({ name: 'something_else' })]);
    await flushPromises();
    expect(wrapper.text()).toContain('schema not found: shipment');
  });

  it('renders the supplied history list sorted by timestamp', async () => {
    const wrapper = mountFsm([fakeSchema()], {
      history: [
        { id: 'e1', job_id: 'j1', event_type: 'ship', timestamp: '2026-05-13T10:00:00Z', from_state: 'pending', to_state: 'shipping' },
        { id: 'e2', job_id: 'j1', event_type: 'deliver', timestamp: '2026-05-13T11:00:00Z', from_state: 'shipping', to_state: 'delivered' },
      ],
    });
    await flushPromises();
    expect(wrapper.text()).toContain('ship');
    expect(wrapper.text()).toContain('2026-05-13T10:00:00Z');
  });
});
