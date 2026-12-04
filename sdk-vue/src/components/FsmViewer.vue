<script setup lang="ts">
/**
 * <FsmViewer /> — compact-mode FSM visualizer.
 *
 * v0.1 supports compact mode only — the reactflow canvas port lives
 * in v0.2. The `compact` prop is accepted for API symmetry with the
 * React side but the component renders the timeline regardless.
 *
 * Schema lookup: SchemasClient.get takes a UUID, not a name. For v0.1
 * we list-and-filter; the schema list is small per tenant and the
 * realtime client doesn't broadcast schema mutations, so a one-shot
 * fetch on mount is sufficient. v0.2 will add a getByName helper to
 * sdk-core and switch this to a direct lookup.
 */
import { computed, onMounted, ref, shallowRef } from 'vue';
import type { SchemaResponse, EventLogEntry } from '@fastyoke/sdk-core';
import { useFastYokeClient } from '../composables/useFastYokeClient';

const props = withDefaults(
  defineProps<{
    schemaName: string;
    currentState?: string;
    compact?: boolean;
    history?: EventLogEntry[];
  }>(),
  { compact: true },
);

const client = useFastYokeClient();
const schema = shallowRef<SchemaResponse | null>(null);
const error = ref<Error | null>(null);

const reachableStates = computed(() => {
  if (!schema.value) return [];
  const def = schema.value.schema_json;
  const set = new Set<string>();
  if (def.initial_state) set.add(def.initial_state);
  for (const t of def.transitions ?? []) {
    set.add(t.from);
    set.add(t.to);
  }
  return [...set];
});

const sortedHistory = computed<EventLogEntry[]>(() => {
  if (!props.history || props.history.length === 0) return [];
  // Sort chronologically by timestamp. Defensive about missing field.
  return [...props.history].sort((a, b) => {
    const ta = a.timestamp ?? '';
    const tb = b.timestamp ?? '';
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });
});

onMounted(async () => {
  try {
    const all = await client.schemas.list();
    const match = all.find((s) => s.name === props.schemaName);
    if (!match) {
      error.value = new Error(`schema not found: ${props.schemaName}`);
      return;
    }
    schema.value = match;
  } catch (e) {
    error.value = e instanceof Error ? e : new Error(String(e));
  }
});
</script>

<template>
  <section
    :class="['fy-fsm-viewer', $attrs.class as string]"
    :data-compact="compact"
  >
    <header v-if="schema" class="fy-fsm-viewer__header">
      <h4 class="fy-fsm-viewer__title">{{ schemaName }}</h4>
      <span v-if="currentState" class="fy-fsm-viewer__current">
        {{ currentState }}
      </span>
    </header>

    <p v-if="error" class="fy-fsm-viewer__error">{{ error.message }}</p>

    <ul v-if="reachableStates.length" class="fy-fsm-viewer__states">
      <li
        v-for="state in reachableStates"
        :key="state"
        class="fy-fsm-viewer__state"
        :data-current="state === currentState"
      >
        {{ state }}
      </li>
    </ul>

    <ol v-if="sortedHistory.length" class="fy-fsm-viewer__history">
      <li v-for="entry in sortedHistory" :key="entry.id" class="fy-fsm-viewer__entry">
        <time :datetime="entry.timestamp">{{ entry.timestamp }}</time>
        <strong>{{ entry.event_type }}</strong>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.fy-fsm-viewer { border: 1px solid var(--fy-border, #e5e7eb); border-radius: 0.5rem; padding: 0.75rem; background: var(--fy-bg, #fff); }
.fy-fsm-viewer__header { display: flex; justify-content: space-between; align-items: baseline; }
.fy-fsm-viewer__title { font-size: 0.875rem; font-weight: 600; margin: 0; }
.fy-fsm-viewer__current { font-size: 0.75rem; color: var(--fy-accent, #2563eb); }
.fy-fsm-viewer__error { color: var(--fy-error, #b91c1c); font-size: 0.875rem; }

.fy-fsm-viewer__states { display: flex; flex-wrap: wrap; gap: 0.375rem; margin: 0.5rem 0 0; padding: 0; list-style: none; }
.fy-fsm-viewer__state {
  font-size: 0.75rem; padding: 0.125rem 0.5rem;
  border-radius: 999px; border: 1px solid var(--fy-border, #d1d5db);
  background: var(--fy-bg-subtle, #f9fafb);
}
.fy-fsm-viewer__state[data-current='true'] {
  background: var(--fy-accent, #2563eb); color: #fff; border-color: transparent;
}

.fy-fsm-viewer__history { margin: 0.75rem 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.8125rem; }
.fy-fsm-viewer__entry { display: flex; gap: 0.5rem; align-items: baseline; }
</style>
