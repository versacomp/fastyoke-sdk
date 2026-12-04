<script setup lang="ts">
defineProps<{
  theme?: string;
}>();
</script>

<template>
  <div
    :class="['fy-shell-top', $attrs.class as string]"
    :data-theme="theme"
  >
    <header class="fy-shell-top__header">
      <slot name="nav" />
      <div v-if="$slots.header" class="fy-shell-top__header-extra">
        <slot name="header" />
      </div>
    </header>
    <main class="fy-shell-top__main">
      <slot />
    </main>
    <footer v-if="$slots.footer" class="fy-shell-top__footer">
      <slot name="footer" />
    </footer>
  </div>
</template>

<style scoped>
.fy-shell-top {
  display: flex; flex-direction: column;
  min-height: 100vh;
  background: var(--fy-bg, #fff);
  color: var(--fy-fg, #111);
}
.fy-shell-top__header { display: flex; align-items: center; justify-content: space-between; padding: 0.75rem 1rem; border-bottom: 1px solid var(--fy-border, #e5e7eb); }
.fy-shell-top__main   { flex: 1; padding: 1rem; }
.fy-shell-top__footer { padding: 0.75rem 1rem; border-top: 1px solid var(--fy-border, #e5e7eb); }
</style>
