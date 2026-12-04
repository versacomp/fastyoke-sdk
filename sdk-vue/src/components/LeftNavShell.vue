<script setup lang="ts">
defineProps<{
  theme?: string;
}>();
</script>

<template>
  <div
    :class="['fy-shell-left', $attrs.class as string]"
    :data-theme="theme"
  >
    <header v-if="$slots.header" class="fy-shell-left__header">
      <slot name="header" />
    </header>
    <aside class="fy-shell-left__nav">
      <slot name="nav" />
    </aside>
    <main class="fy-shell-left__main">
      <slot />
    </main>
    <footer v-if="$slots.footer" class="fy-shell-left__footer">
      <slot name="footer" />
    </footer>
  </div>
</template>

<style scoped>
.fy-shell-left {
  display: grid;
  grid-template-columns: var(--fy-shell-left-nav-width, 14rem) 1fr;
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    'header header'
    'nav    main'
    'footer footer';
  min-height: 100vh;
  background: var(--fy-bg, #fff);
  color: var(--fy-fg, #111);
}
.fy-shell-left__header { grid-area: header; padding: 0.75rem 1rem; border-bottom: 1px solid var(--fy-border, #e5e7eb); }
.fy-shell-left__nav    { grid-area: nav;    padding: 1rem;        border-right: 1px solid var(--fy-border, #e5e7eb); }
.fy-shell-left__main   { grid-area: main;   padding: 1rem; }
.fy-shell-left__footer { grid-area: footer; padding: 0.75rem 1rem; border-top: 1px solid var(--fy-border, #e5e7eb); }
</style>
