/**
 * @fastyoke/sdk-vue — public entry point.
 *
 * Vue 3 bindings wrapping @fastyoke/sdk-core. Preview release; pin a
 * version and expect breaking changes in v0.x.
 */

export {
  FastYokePlugin,
  FASTYOKE_CLIENT_KEY,
  type FastYokePluginOptions,
  type FastYokeInjected,
} from './plugin';

export { useFastYokeClient } from './composables/useFastYokeClient';

export {
  useEntity,
  type UseEntityOptions,
  type UseEntityResult,
} from './composables/useEntity';
export {
  useFsmJob,
  type UseFsmJobOptions,
  type UseFsmJobResult,
} from './composables/useFsmJob';
export {
  useEvents,
  type UseEventsResult,
} from './composables/useEvents';

export { default as ToggleSwitch } from './components/ToggleSwitch.vue';
export { default as LeftNavShell } from './components/LeftNavShell.vue';
export { default as TopNavShell } from './components/TopNavShell.vue';
export { default as EntitySelect } from './components/EntitySelect.vue';
export { default as SmartField } from './components/SmartField.vue';
export { default as FsmViewer } from './components/FsmViewer.vue';
export { default as WorkflowSection } from './components/WorkflowSection.vue';
