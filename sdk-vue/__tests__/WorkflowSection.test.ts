import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import WorkflowSection from '../src/components/WorkflowSection.vue';
import { FastYokePlugin } from '../src/plugin';
import { makeStubClient, fakeJob } from './helpers';
import type { FastYokeClient } from '@fastyoke/sdk-core';

function mountSection(setup: (c: FastYokeClient) => void) {
  const client = makeStubClient();
  setup(client);
  return mount(WorkflowSection, {
    props: { entityType: 'customer', entityId: 'cust_1' },
    global: { plugins: [[FastYokePlugin, { client }]] },
  });
}

describe('<WorkflowSection />', () => {
  it('shows empty state when no jobs exist', async () => {
    const wrapper = mountSection((c) => {
      c.jobs.list = vi.fn().mockResolvedValue([]);
      c.jobs.history = vi.fn().mockResolvedValue([]);
    });
    await flushPromises();
    expect(wrapper.text()).toContain('No workflow jobs yet.');
  });

  it('lists each job with schema name and current state', async () => {
    const wrapper = mountSection((c) => {
      c.jobs.list = vi.fn().mockResolvedValue([
        fakeJob({ id: 'j1', schema_name: 'shipment', current_state: 'pending' }),
        fakeJob({ id: 'j2', schema_name: 'billing', current_state: 'paid' }),
      ]);
      c.jobs.history = vi.fn().mockResolvedValue([]);
    });
    await flushPromises();
    expect(wrapper.text()).toContain('shipment');
    expect(wrapper.text()).toContain('pending');
    expect(wrapper.text()).toContain('billing');
    expect(wrapper.text()).toContain('paid');
  });

  it('renders the combined event log under the jobs list', async () => {
    const wrapper = mountSection((c) => {
      c.jobs.list = vi.fn().mockResolvedValue([fakeJob({ id: 'j1' })]);
      c.jobs.history = vi.fn().mockResolvedValue([
        { id: 'e1', job_id: 'j1', event_type: 'mark_paid', timestamp: '2026-05-13T01:00:00Z', from_state: 'pending', to_state: 'paid' },
      ]);
    });
    await flushPromises();
    expect(wrapper.text()).toContain('mark_paid');
  });

  it('shows error when jobs.list rejects', async () => {
    const wrapper = mountSection((c) => {
      c.jobs.list = vi.fn().mockRejectedValue(new Error('offline'));
    });
    await flushPromises();
    expect(wrapper.text()).toContain('offline');
  });
});
