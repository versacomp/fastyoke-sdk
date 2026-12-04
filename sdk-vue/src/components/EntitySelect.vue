<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import type { EntityResponse, ListEntitiesParams } from '@fastyoke/sdk-core';
import { useFastYokeClient } from '../composables/useFastYokeClient';

/**
 * <EntitySelect /> — v-model-driven dropdown for choosing among
 * entities of a given type. Loads via
 * `client.entities.list(entityType, filter?)` on mount; renders one
 * `<option>` per record, labelled by `displayField` (defaults to
 * 'name', falls back to `id` when the key is missing on
 * `data_payload`). Emits `null` when the placeholder is selected.
 *
 * sdk-core contract (verified against `EntitiesClient.list`):
 *   - signature: `list(entityName: string, params?: ListEntitiesParams)`
 *   - return shape: `Promise<PagedEntityResponse>` where the array
 *     of rows lives on `.records` (NOT `.items` — backend's paging
 *     envelope uses `records` everywhere).
 *
 * The `filter` prop is forwarded verbatim into `ListEntitiesParams`
 * so callers can pass `filterField` / `filterValue` / `search` /
 * `page` / `pageSize`. Typed as `Record<string, string>` for
 * ergonomic v-bind use; cast at the call site keeps the public
 * prop API simple without leaking the sdk-core query DSL.
 */
const props = withDefaults(
  defineProps<{
    entityType: string;
    modelValue: string | null;
    filter?: Record<string, string>;
    displayField?: string;
    disabled?: boolean;
  }>(),
  { disabled: false, displayField: 'name' },
);

const emit = defineEmits<{
  'update:modelValue': [value: string | null];
}>();

const client = useFastYokeClient();
const entities = shallowRef<EntityResponse[]>([]);
const isLoading = ref<boolean>(true);
const error = ref<Error | null>(null);

const options = computed(() =>
  entities.value.map((e) => ({
    id: e.id,
    label:
      (e.data_payload?.[props.displayField] as string | undefined) ?? e.id,
  })),
);

onMounted(async () => {
  isLoading.value = true;
  error.value = null;
  try {
    const result = await client.entities.list(
      props.entityType,
      props.filter as ListEntitiesParams | undefined,
    );
    entities.value = result.records;
  } catch (e) {
    error.value = e instanceof Error ? e : new Error(String(e));
  } finally {
    isLoading.value = false;
  }
});

function onInput(e: Event): void {
  const target = e.target as HTMLSelectElement;
  emit('update:modelValue', target.value === '' ? null : target.value);
}
</script>

<template>
  <div :class="['fy-entity-select', $attrs.class as string]">
    <select
      class="fy-entity-select__field"
      :value="modelValue ?? ''"
      :disabled="disabled || isLoading"
      @change="onInput"
    >
      <option value="">{{ isLoading ? 'Loading…' : '— select —' }}</option>
      <option v-for="opt in options" :key="opt.id" :value="opt.id">
        {{ opt.label }}
      </option>
    </select>
    <p v-if="error" class="fy-entity-select__error">{{ error.message }}</p>
  </div>
</template>

<style scoped>
.fy-entity-select__field {
  width: 100%;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--fy-border, #d1d5db);
  border-radius: 0.375rem;
  background: var(--fy-bg, #fff);
  color: var(--fy-fg, #111);
  font: inherit;
}
.fy-entity-select__field:disabled { opacity: 0.5; cursor: not-allowed; }
.fy-entity-select__error { color: var(--fy-error, #b91c1c); font-size: 0.875rem; margin: 0.25rem 0 0; }
</style>
