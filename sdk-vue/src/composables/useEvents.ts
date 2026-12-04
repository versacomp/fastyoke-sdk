/**
 * useEvents — always-live stream of every realtime event the
 * provider sees. The caller passes an optional predicate to filter;
 * if it returns false, the event is dropped before it reaches the
 * `events` ref.
 *
 * The composable opens the subscription in `onMounted` (guarded by
 * `isBrowser()` + `ssrSafeRealtime`) and tears it down in
 * `onUnmounted`. Callers can also invoke `close()` manually if they
 * want the stream to stop before the component unmounts (e.g.
 * once they've collected enough events).
 *
 * Implementation note: events are pushed into the ref by replacing
 * the array. Vue's `ref<Array>` reactivity tracks `.value` writes,
 * not mutations, so `events.value = [...events.value, event]`
 * triggers consumers reliably without needing `triggerRef` or a
 * `shallowRef` + manual notify.
 */

import { onMounted, onUnmounted, ref, type Ref } from 'vue';
import type { RealtimeEvent } from '@fastyoke/sdk-core';
import { isBrowser } from '../internal/ssrSafe';
import { useFastYokeInjected } from './useFastYokeClient';

export interface UseEventsResult {
  events: Ref<RealtimeEvent[]>;
  close: () => void;
}

export function useEvents(
  filter?: (event: RealtimeEvent) => boolean,
): UseEventsResult {
  const { client, ssrSafeRealtime } = useFastYokeInjected();
  const events = ref<RealtimeEvent[]>([]);
  let unsubscribe: (() => void) | null = null;

  function close(): void {
    unsubscribe?.();
    unsubscribe = null;
  }

  onMounted(() => {
    if (!isBrowser() || !ssrSafeRealtime) return;
    unsubscribe = client.realtime.subscribe((event: RealtimeEvent) => {
      if (filter && !filter(event)) return;
      events.value = [...events.value, event];
    });
  });

  onUnmounted(close);

  return { events, close };
}
