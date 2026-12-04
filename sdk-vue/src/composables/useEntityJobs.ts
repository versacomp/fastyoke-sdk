/**
 * useEntityJobs — INTERNAL composable backing <WorkflowSection />.
 *
 * Not part of the package's public entry point. Consumers should
 * compose `useFsmJob` and `useEvents` directly.
 *
 * Lists every FSM job referencing the given entity. The wire-layer
 * `JobsClient.list` accepts a flat `{ entityId? }` filter (no
 * `entity_type` / `entity_name` discriminator), so the entity type
 * is implicit in whatever id was passed. Refreshes on any realtime
 * `transition` event whose `job_id` matches a job already in the
 * list — that's good enough for the workflow panel; brand-new jobs
 * spawned elsewhere are picked up on the next explicit `refresh()`.
 */

import { onMounted, onUnmounted, ref, shallowRef, type Ref } from 'vue';
import type { JobResponse, RealtimeEvent } from '@fastyoke/sdk-core';
import { isBrowser } from '../internal/ssrSafe';
import { useFastYokeInjected } from './useFastYokeClient';

export interface UseEntityJobsResult {
  jobs: Ref<JobResponse[]>;
  isLoading: Ref<boolean>;
  error: Ref<Error | null>;
  refresh: () => Promise<void>;
}

export function useEntityJobs(entityId: string): UseEntityJobsResult {
  const { client, ssrSafeRealtime } = useFastYokeInjected();
  const jobs = shallowRef<JobResponse[]>([]);
  const isLoading = ref<boolean>(true);
  const error = ref<Error | null>(null);

  async function refresh(): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      // `JobsClient.list` returns `JobResponse[]` directly (verified
      // against frontend/sdk-core/src/client/jobs.ts) — no page wrapper.
      jobs.value = await client.jobs.list({ entityId });
    } catch (e) {
      error.value = e instanceof Error ? e : new Error(String(e));
    } finally {
      isLoading.value = false;
    }
  }

  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    void refresh();
    if (!isBrowser() || !ssrSafeRealtime) return;
    unsubscribe = client.realtime.subscribe((event: RealtimeEvent) => {
      if (
        event.kind === 'transition' &&
        jobs.value.some((j) => j.id === event.job_id)
      ) {
        void refresh();
      }
    });
  });

  onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  return { jobs, isLoading, error, refresh };
}
