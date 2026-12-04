<script setup lang="ts">
/**
 * <SmartField /> — annotation-driven field renderer.
 *
 * v0.1 supports the LCAP types that have a clear single-input
 * Vue equivalent: enum (→ select), longtext/text (→ textarea),
 * number (→ number input), boolean (→ checkbox), timestamp
 * (→ datetime-local), string (→ text input, default fallback).
 *
 * `'fsm_state_ref'`, `'file_ref'`, and `'relationship'` field types
 * intentionally fall through to a text input for v0.1 — those
 * domain-specific pickers will land in v0.2 alongside the React
 * SDK's resolver port to sdk-core. Each falls-through type still
 * sets `data-field-type` so styling and tests can target them.
 *
 * The annotation `field_key` is rendered as a label-for fallback
 * if `annotation.label` is empty. `options_json` drives the enum
 * options.
 */
import { computed } from 'vue';
import type { EntityFieldAnnotation } from '@fastyoke/sdk-core';

const props = withDefaults(
  defineProps<{
    annotation: EntityFieldAnnotation;
    modelValue: unknown;
    disabled?: boolean;
    density?: 'comfortable' | 'compact';
  }>(),
  { disabled: false, density: 'comfortable' },
);

const emit = defineEmits<{
  'update:modelValue': [value: unknown];
}>();

/** Resolve to the v0.1 canonical buckets: 'enum' | 'longtext' | 'number' | 'boolean' | 'timestamp' | 'string'. */
const resolvedType = computed<'enum' | 'longtext' | 'number' | 'boolean' | 'timestamp' | 'string'>(() => {
  const t = props.annotation.field_type;
  if (t === 'enum') return 'enum';
  if (t === 'longtext' || t === 'text') return 'longtext';
  if (t === 'number') return 'number';
  if (t === 'boolean') return 'boolean';
  if (t === 'timestamp') return 'timestamp';
  // string + fsm_state_ref + file_ref + relationship + null/undefined → text input.
  return 'string';
});

const options = computed(() => props.annotation.options_json ?? []);
const label = computed(() => props.annotation.label ?? props.annotation.field_key);

function asString(v: unknown): string {
  return v == null ? '' : String(v);
}

function emitInput(e: Event): void {
  const target = e.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  emit('update:modelValue', target.value);
}

function emitNumber(e: Event): void {
  const target = e.target as HTMLInputElement;
  emit('update:modelValue', target.value === '' ? null : Number(target.value));
}

function emitBool(e: Event): void {
  const target = e.target as HTMLInputElement;
  emit('update:modelValue', target.checked);
}
</script>

<template>
  <label
    :class="['fy-field', `fy-field--${density}`, $attrs.class as string]"
    :data-field-type="annotation.field_type ?? 'string'"
  >
    <span v-if="label" class="fy-field__label">{{ label }}</span>

    <select
      v-if="resolvedType === 'enum'"
      class="fy-field__input"
      :value="asString(modelValue)"
      :disabled="disabled"
      @change="emitInput"
    >
      <option v-if="options.length === 0" value="">—</option>
      <option v-for="opt in options" :key="opt.value" :value="opt.value">
        {{ opt.label }}
      </option>
    </select>

    <textarea
      v-else-if="resolvedType === 'longtext'"
      class="fy-field__input fy-field__input--textarea"
      :value="asString(modelValue)"
      :disabled="disabled"
      rows="3"
      @input="emitInput"
    />

    <input
      v-else-if="resolvedType === 'number'"
      type="number"
      class="fy-field__input"
      :value="modelValue ?? ''"
      :disabled="disabled"
      @input="emitNumber"
    />

    <input
      v-else-if="resolvedType === 'boolean'"
      type="checkbox"
      class="fy-field__input fy-field__input--checkbox"
      :checked="Boolean(modelValue)"
      :disabled="disabled"
      @change="emitBool"
    />

    <input
      v-else-if="resolvedType === 'timestamp'"
      type="datetime-local"
      class="fy-field__input"
      :value="asString(modelValue)"
      :disabled="disabled"
      @input="emitInput"
    />

    <input
      v-else
      type="text"
      class="fy-field__input"
      :value="asString(modelValue)"
      :disabled="disabled"
      @input="emitInput"
    />
  </label>
</template>

<style scoped>
.fy-field { display: flex; flex-direction: column; gap: 0.25rem; }
.fy-field--compact { gap: 0.125rem; }
.fy-field__label { font-size: 0.875rem; color: var(--fy-fg-muted, #6b7280); }

.fy-field__input {
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--fy-border, #d1d5db);
  border-radius: 0.375rem;
  background: var(--fy-bg, #fff);
  color: var(--fy-fg, #111);
  font: inherit;
  width: 100%;
}
.fy-field--compact .fy-field__input { padding: 0.375rem 0.5rem; }
.fy-field__input--textarea { resize: vertical; }
.fy-field__input--checkbox { width: auto; }
.fy-field__input:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
