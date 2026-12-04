/**
 * useEntityEventLog — INTERNAL composable backing <WorkflowSection />.
 *
 * Not part of the package's public entry point.
 *
 * Fetches and merges the `event_log` entries for every job in
 * `jobIds`. Accepts either a `Ref<string[]>` or a plain `string[]`;
 * when given a ref, re-fetches automatically as the list of jobs
 * grows (so <WorkflowSection /> can pass `computed(() =>
 * jobs.value.map(j => j.id))` and the merged log stays current).
 *
 * Sort key: `EventLogEntry.timestamp` (verified against
 * `EventLogEntryZ` in sdk-core/src/types/common.ts — there is no
 * `created_at` field on this row). Oldest first.
 */

import {
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from 'vue';
import type { EventLogEntry, RealtimeEvent } from '@fastyoke/sdk-core';
import { isBrowser } from '../internal/ssrSafe';
import { useFastYokeInjected } from './useFastYokeClient';

export interface UseEntityEventLogResult {
  events: Ref<EventLogEntry[]>;
  isLoading: Ref<boolean>;
  error: Ref<Error | null>;
  refresh: () => Promise<void>;
}

export function useEntityEventLog(
  jobIds: Ref<string[]> | string[],
): UseEntityEventLogResult {
  const { client, ssrSafeRealtime } = useFastYokeInjected();
  const events = shallowRef<EventLogEntry[]>([]);
  const isLoading = ref<boolean>(true);
  const error = ref<Error | null>(null);

  function currentJobIds(): string[] {
    return Array.isArray(jobIds) ? jobIds : jobIds.value;
  }

  async function refresh(): Promise<void> {
    const ids = currentJobIds();
    isLoading.value = true;
    error.value = null;
    if (ids.length === 0) {
      events.value = [];
      isLoading.value = false;
      return;
    }
    try {
      const histories = await Promise.all(
        ids.map((id) => client.jobs.history(id)),
      );
      events.value = histories.flat().sort((a, b) => {
        // `EventLogEntry.timestamp` is a required string on the
        // sdk-core zod schema; the fallback to '' is defensive only.
        const ta = a.timestamp ?? '';
        const tb = b.timestamp ?? '';
        return ta < tb ? -1 : ta > tb ? 1 : 0;
      });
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
        currentJobIds().includes(event.job_id)
      ) {
        void refresh();
      }
    });
  });

  onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  // Track ref-form jobIds so <WorkflowSection /> can swap in new lists
  // (e.g. when a new job spawns for the entity). Plain-array callers
  // get a one-shot fetch — no watcher to register.
  if (!Array.isArray(jobIds)) {
    watch(
      () => jobIds.value.join('|'),
      () => {
        void refresh();
      },
    );
  }

  return { events, isLoading, error, refresh };
}
