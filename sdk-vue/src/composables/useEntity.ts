/**
 * useEntity — fetch a single entity record by `(entityName, id)` and
 * keep it live by subscribing to `entity_mutation` realtime events
 * for the matching `record_id`.
 *
 * Signature mirrors `EntitiesClient.get(entityName, id)` — the
 * backend route is `/api/v1/tenant/entities/:entityName/:id`, so
 * both arguments are mandatory.
 *
 * Live by default; opt out per-call with `{ live: false }`. The
 * realtime subscription is gated by `isBrowser()` AND the plugin's
 * `ssrSafeRealtime` flag, so SSR hydration never opens a socket.
 */

import { onMounted, onUnmounted, ref, shallowRef, type Ref } from 'vue';
import type { EntityResponse, RealtimeEvent } from '@fastyoke/sdk-core';
import { isBrowser } from '../internal/ssrSafe';
import { useFastYokeInjected } from './useFastYokeClient';

export interface UseEntityOptions {
  /** Subscribe to realtime mutation events and re-fetch on match. Default: true. */
  live?: boolean;
}

export interface UseEntityResult {
  data: Ref<EntityResponse | null>;
  error: Ref<Error | null>;
  isLoading: Ref<boolean>;
  refresh: () => Promise<void>;
}

export function useEntity(
  entityName: string,
  id: string,
  options: UseEntityOptions = {},
): UseEntityResult {
  const { client, ssrSafeRealtime } = useFastYokeInjected();
  const live = options.live ?? true;

  const data = shallowRef<EntityResponse | null>(null);
  const error = ref<Error | null>(null);
  const isLoading = ref<boolean>(true);

  async function refresh(): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      data.value = await client.entities.get(entityName, id);
    } catch (e) {
      error.value = e instanceof Error ? e : new Error(String(e));
    } finally {
      isLoading.value = false;
    }
  }

  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    void refresh();
    if (!live || !isBrowser() || !ssrSafeRealtime) return;
    unsubscribe = client.realtime.subscribe((event: RealtimeEvent) => {
      // EntityMutationRealtimeEvent carries `record_id` (the entity row's
      // primary key) and `entity_name` (the discriminator). Match both so
      // a mutation on another kind that happens to share an id never
      // triggers a spurious refetch.
      if (
        event.kind === 'entity_mutation' &&
        event.entity_name === entityName &&
        event.record_id === id
      ) {
        void refresh();
      }
    });
  });

  onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  return { data, error, isLoading, refresh };
}
