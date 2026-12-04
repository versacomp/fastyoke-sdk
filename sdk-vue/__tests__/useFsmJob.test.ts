import { describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { useFsmJob } from '../src/composables/useFsmJob';
import { fakeJob, makeStubClient, mountWithPlugin } from './helpers';

describe('useFsmJob', () => {
  it('fetches the job on mount and populates the data ref', async () => {
    const stub = makeStubClient();
    const job = fakeJob({ id: 'job_42' });
    stub.jobs.get = vi.fn().mockResolvedValue(job);

    const { result } = mountWithPlugin(() => useFsmJob('job_42'), {
      client: stub,
    });
    await flushPromises();

    expect(stub.jobs.get).toHaveBeenCalledWith('job_42');
    expect(result.data.value).toEqual(job);
    expect(result.error.value).toBeNull();
    expect(result.isLoading.value).toBe(false);
  });

  it('transition() calls jobs.transition with { eventType } and updates data', async () => {
    const stub = makeStubClient();
    const initial = fakeJob({ id: 'job_42', current_state: 'pending' });
    const next = fakeJob({ id: 'job_42', current_state: 'shipped' });
    stub.jobs.get = vi.fn().mockResolvedValue(initial);
    stub.jobs.transition = vi.fn().mockResolvedValue(next);

    const { result } = mountWithPlugin(() => useFsmJob('job_42'), {
      client: stub,
    });
    await flushPromises();

    await result.transition('ship');
    expect(stub.jobs.transition).toHaveBeenCalledWith('job_42', {
      eventType: 'ship',
    });
    expect(result.data.value).toEqual(next);
    expect(result.error.value).toBeNull();
  });

  it('transition() re-throws on rejection and populates the error ref', async () => {
    const stub = makeStubClient();
    stub.jobs.get = vi.fn().mockResolvedValue(fakeJob({ id: 'job_42' }));
    const boom = new Error('guard rejected');
    stub.jobs.transition = vi.fn().mockRejectedValue(boom);

    const { result } = mountWithPlugin(() => useFsmJob('job_42'), {
      client: stub,
    });
    await flushPromises();

    await expect(result.transition('ship')).rejects.toThrow('guard rejected');
    expect(result.error.value).toEqual(boom);
  });

  it('cancel() calls jobs.cancel with { reason, targetState }', async () => {
    const stub = makeStubClient();
    stub.jobs.get = vi.fn().mockResolvedValue(fakeJob({ id: 'job_42' }));
    const cancelled = fakeJob({ id: 'job_42', current_state: 'archived' });
    stub.jobs.cancel = vi.fn().mockResolvedValue(cancelled);

    const { result } = mountWithPlugin(() => useFsmJob('job_42'), {
      client: stub,
    });
    await flushPromises();

    await result.cancel('lost in transit', 'archived');
    expect(stub.jobs.cancel).toHaveBeenCalledWith('job_42', {
      reason: 'lost in transit',
      targetState: 'archived',
    });
    expect(result.data.value).toEqual(cancelled);
  });
});
