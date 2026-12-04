import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { flushPromises } from '@vue/test-utils';
import { useEntityEventLog } from '../src/composables/useEntityEventLog';
import { mountWithPlugin, makeStubClient } from './helpers';

describe('useEntityEventLog', () => {
  it('flattens histories of every supplied jobId in chronological order', async () => {
    const client = makeStubClient();
    client.jobs.history = vi.fn().mockImplementation((id: string) =>
      Promise.resolve([
        {
          id: `${id}-e1`,
          job_id: id,
          event_type: 'created',
          from_state: null,
          to_state: 'pending',
          timestamp: '2026-05-13T01:00:00Z',
        },
        {
          id: `${id}-e2`,
          job_id: id,
          event_type: 'updated',
          from_state: 'pending',
          to_state: 'shipped',
          timestamp: '2026-05-13T03:00:00Z',
        },
      ]),
    );
    const { result } = mountWithPlugin(
      () => useEntityEventLog(['j1', 'j2']),
      { client },
    );
    await flushPromises();
    expect(result.events.value).toHaveLength(4);
    const stamps = result.events.value.map((e) => e.timestamp);
    expect([...stamps].sort()).toEqual(stamps); // already sorted
  });

  it('returns empty list when jobIds is empty', async () => {
    const client = makeStubClient();
    client.jobs.history = vi.fn();
    const { result } = mountWithPlugin(
      () => useEntityEventLog([]),
      { client },
    );
    await flushPromises();
    expect(result.events.value).toEqual([]);
    expect(client.jobs.history).not.toHaveBeenCalled();
  });

  it('populates error ref when history rejects', async () => {
    const client = makeStubClient();
    client.jobs.history = vi.fn().mockRejectedValue(new Error('history offline'));
    const { result } = mountWithPlugin(
      () => useEntityEventLog(['j1']),
      { client },
    );
    await flushPromises();
    expect(result.error.value?.message).toBe('history offline');
  });

  it('re-fetches when the jobIds ref changes', async () => {
    const client = makeStubClient();
    client.jobs.history = vi.fn().mockResolvedValue([]);
    const ids = ref<string[]>(['j1']);
    const { result } = mountWithPlugin(
      () => useEntityEventLog(ids),
      { client },
    );
    await flushPromises();
    expect(client.jobs.history).toHaveBeenCalledTimes(1);
    ids.value = ['j1', 'j2'];
    await flushPromises();
    // The watch triggers refresh which calls history once per id.
    expect(client.jobs.history).toHaveBeenCalledTimes(3); // 1 initial + 2 in second refresh
    expect(result).toBeDefined();
  });
});
