import { describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { useEntityJobs } from '../src/composables/useEntityJobs';
import { mountWithPlugin, makeStubClient, fakeJob } from './helpers';

describe('useEntityJobs', () => {
  it('lists jobs filtered by entityId', async () => {
    const client = makeStubClient();
    const jobs = [fakeJob({ id: 'j1' }), fakeJob({ id: 'j2' })];
    client.jobs.list = vi.fn().mockResolvedValue(jobs);

    const { result } = mountWithPlugin(() => useEntityJobs('cust_1'), { client });
    await flushPromises();
    expect(result.jobs.value).toEqual(jobs);
    expect(client.jobs.list).toHaveBeenCalledWith({ entityId: 'cust_1' });
  });

  it('populates error ref when list rejects', async () => {
    const client = makeStubClient();
    client.jobs.list = vi.fn().mockRejectedValue(new Error('offline'));
    const { result } = mountWithPlugin(() => useEntityJobs('cust_1'), { client });
    await flushPromises();
    expect(result.error.value?.message).toBe('offline');
  });

  it('refresh() re-fetches', async () => {
    const client = makeStubClient();
    client.jobs.list = vi
      .fn()
      .mockResolvedValueOnce([fakeJob({ id: 'j1' })])
      .mockResolvedValueOnce([fakeJob({ id: 'j1' }), fakeJob({ id: 'j2' })]);
    const { result } = mountWithPlugin(() => useEntityJobs('cust_1'), { client });
    await flushPromises();
    expect(result.jobs.value).toHaveLength(1);
    await result.refresh();
    expect(result.jobs.value).toHaveLength(2);
  });
});
