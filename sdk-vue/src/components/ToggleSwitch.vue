<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    label?: string;
    disabled?: boolean;
  }>(),
  { disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
}>();

const ariaChecked = computed(() => (props.modelValue ? 'true' : 'false'));

function toggle(): void {
  if (props.disabled) return;
  emit('update:modelValue', !props.modelValue);
}
</script>

<template>
  <label
    :class="['fy-toggle', $attrs.class as string]"
    :data-checked="modelValue"
    :data-disabled="disabled"
    role="switch"
    :aria-checked="ariaChecked"
    :aria-disabled="disabled ? 'true' : 'false'"
  >
    <button
      type="button"
      class="fy-toggle__button"
      :disabled="disabled"
      @click="toggle"
    >
      <span class="fy-toggle__thumb" />
    </button>
    <span v-if="label" class="fy-toggle__label">{{ label }}</span>
  </label>
</template>

<style scoped>
.fy-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}
.fy-toggle[data-disabled='true'] { cursor: not-allowed; opacity: 0.5; }

.fy-toggle__button {
  width: 2.25rem; height: 1.25rem;
  border-radius: 999px;
  background: var(--fy-toggle-off, #cbd5e1);
  border: none; padding: 2px;
  display: inline-flex; align-items: center;
  transition: background 120ms ease;
}
.fy-toggle[data-checked='true'] .fy-toggle__button {
  background: var(--fy-toggle-on, var(--fy-accent, #2563eb));
}

.fy-toggle__thumb {
  width: 1rem; height: 1rem; border-radius: 999px;
  background: #fff;
  transform: translateX(0);
  transition: transform 120ms ease;
}
.fy-toggle[data-checked='true'] .fy-toggle__thumb {
  transform: translateX(1rem);
}

.fy-toggle__label {
  font-size: 0.875rem;
}
</style>
