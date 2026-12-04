/**
 * useFsmJob — fetch a single FSM job by id, expose its current state
 * reactively, and surface `transition()` + `cancel()` action helpers
 * that pass through to sdk-core. Errors thrown by either action are
 * captured on the `error` ref AND re-thrown so callers can wire their
 * own UI feedback (e.g. close a modal only on success).
 *
 * Realtime: subscribes to `transition` events scoped to this job
 * when `live` is true (default). The subscription opens in
 * `onMounted` guarded by `isBrowser()` + `ssrSafeRealtime`, matching
 * the SSR-safety contract from `useEntity`.
 *
 * The public `transition(event, payload?)` and `cancel(reason, targetState?)`
 * signatures are intentionally stable for ISVs even though the
 * underlying sdk-core wire shape (`TransitionInput.eventType`,
 * `CancelInput.targetState`) differs. The `payload` argument is
 * accepted for forward-compat — current `JobsClient.transition`
 * doesn't forward an arbitrary payload to the wire (only
 * `event_type` + optional `context_record_id`), so an explicit
 * `payload` is ignored. When the wire shape grows a payload slot
 * we'll thread it through without breaking callers.
 */

import { onMounted, onUnmounted, ref, shallowRef, type Ref } from 'vue';
import type { JobResponse, RealtimeEvent } from '@fastyoke/sdk-core';
import { isBrowser } from '../internal/ssrSafe';
import { useFastYokeInjected } from './useFastYokeClient';

export interface UseFsmJobOptions {
  live?: boolean;
}

export interface UseFsmJobResult {
  data: Ref<JobResponse | null>;
  error: Ref<Error | null>;
  isLoading: Ref<boolean>;
  transition: (event: string, payload?: Record<string, unknown>) => Promise<void>;
  cancel: (reason: string, targetState?: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useFsmJob(
  jobId: string,
  options: UseFsmJobOptions = {},
): UseFsmJobResult {
  const { client, ssrSafeRealtime } = useFastYokeInjected();
  const live = options.live ?? true;

  const data = shallowRef<JobResponse | null>(null);
  const error = ref<Error | null>(null);
  const isLoading = ref<boolean>(true);

  async function refresh(): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      data.value = await client.jobs.get(jobId);
    } catch (e) {
      error.value = e instanceof Error ? e : new Error(String(e));
    } finally {
      isLoading.value = false;
    }
  }

  async function transition(
    eventName: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _payload: Record<string, unknown> = {},
  ): Promise<void> {
    error.value = null;
    try {
      // Real `JobsClient.transition` accepts `{ eventType, contextRecordId? }`.
      // Today the wire layer doesn't forward an arbitrary payload — accept
      // the arg for forward-compat (see file header) but don't lie about
      // sending it.
      data.value = await client.jobs.transition(jobId, { eventType: eventName });
    } catch (e) {
      error.value = e instanceof Error ? e : new Error(String(e));
      throw e;
    }
  }

  async function cancel(reason: string, targetState?: string): Promise<void> {
    error.value = null;
    try {
      data.value = await client.jobs.cancel(jobId, {
        reason,
        targetState: targetState ?? 'cancelled',
      });
    } catch (e) {
      error.value = e instanceof Error ? e : new Error(String(e));
      throw e;
    }
  }

  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    void refresh();
    if (!live || !isBrowser() || !ssrSafeRealtime) return;
    unsubscribe = client.realtime.subscribe((event: RealtimeEvent) => {
      if (event.kind === 'transition' && event.job_id === jobId) {
        void refresh();
      }
    });
  });

  onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  return { data, error, isLoading, transition, cancel, refresh };
}
