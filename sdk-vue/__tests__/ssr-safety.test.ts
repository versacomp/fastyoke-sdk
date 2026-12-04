import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderToString } from '@vue/server-renderer';
import { createSSRApp, defineComponent, h } from 'vue';
import { FastYokePlugin } from '../src/plugin';
import { useEntity } from '../src/composables/useEntity';
import { useFsmJob } from '../src/composables/useFsmJob';
import { useEvents } from '../src/composables/useEvents';
import SmartField from '../src/components/SmartField.vue';
import EntitySelect from '../src/components/EntitySelect.vue';
import FsmViewer from '../src/components/FsmViewer.vue';
import ToggleSwitch from '../src/components/ToggleSwitch.vue';
import WorkflowSection from '../src/components/WorkflowSection.vue';
import LeftNavShell from '../src/components/LeftNavShell.vue';
import TopNavShell from '../src/components/TopNavShell.vue';
import { makeStubClient } from './helpers';
import type { EntityFieldAnnotation } from '@fastyoke/sdk-core';

const ORIGINAL_WINDOW = globalThis.window;
const ORIGINAL_DOCUMENT = globalThis.document;

beforeEach(() => {
  // Simulate Node SSR environment — no window, no document.
  vi.stubGlobal('window', undefined);
  vi.stubGlobal('document', undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  // Reassert happy-dom's globals after each test so the rest of the
  // suite (and any subsequent file) keeps its browser-like
  // environment.
  if (ORIGINAL_WINDOW) globalThis.window = ORIGINAL_WINDOW;
  if (ORIGINAL_DOCUMENT) globalThis.document = ORIGINAL_DOCUMENT;
});

async function renderComposable(setup: () => unknown): Promise<string> {
  const client = makeStubClient();
  const App = defineComponent({
    setup() {
      setup();
      return () => h('div');
    },
  });
  const app = createSSRApp(App);
  app.use(FastYokePlugin, { client });
  return renderToString(app);
}

async function renderComponent(
  component: unknown,
  props: Record<string, unknown> = {},
): Promise<string> {
  const client = makeStubClient();
  const app = createSSRApp({
    render: () => h(component as never, props),
  });
  app.use(FastYokePlugin, { client });
  return renderToString(app);
}

describe('SSR-safety matrix — composables', () => {
  it('useEntity does not reference window at setup time', async () => {
    await expect(renderComposable(() => useEntity('customer', 'e1'))).resolves.toBeTypeOf('string');
  });

  it('useFsmJob does not reference window at setup time', async () => {
    await expect(renderComposable(() => useFsmJob('j1'))).resolves.toBeTypeOf('string');
  });

  it('useEvents does not reference window at setup time', async () => {
    await expect(renderComposable(() => useEvents())).resolves.toBeTypeOf('string');
  });
});

describe('SSR-safety matrix — components', () => {
  it('SmartField renders to a string', async () => {
    const annotation: EntityFieldAnnotation = {
      field_key: 'a',
      field_type: 'string',
    };
    await expect(
      renderComponent(SmartField, { annotation, modelValue: 'x' }),
    ).resolves.toContain('input');
  });

  it('EntitySelect renders to a string', async () => {
    await expect(
      renderComponent(EntitySelect, { entityType: 'customer', modelValue: null }),
    ).resolves.toContain('select');
  });

  it('FsmViewer renders to a string', async () => {
    await expect(
      renderComponent(FsmViewer, { schemaName: 'shipment' }),
    ).resolves.toContain('fy-fsm-viewer');
  });

  it('ToggleSwitch renders to a string', async () => {
    await expect(
      renderComponent(ToggleSwitch, { modelValue: false, label: 'Active' }),
    ).resolves.toContain('Active');
  });

  it('WorkflowSection renders to a string', async () => {
    await expect(
      renderComponent(WorkflowSection, {
        entityType: 'customer',
        entityId: 'c1',
      }),
    ).resolves.toContain('Workflow');
  });

  it('LeftNavShell renders to a string', async () => {
    await expect(renderComponent(LeftNavShell)).resolves.toContain('fy-shell-left');
  });

  it('TopNavShell renders to a string', async () => {
    await expect(renderComponent(TopNavShell)).resolves.toContain('fy-shell-top');
  });
});
