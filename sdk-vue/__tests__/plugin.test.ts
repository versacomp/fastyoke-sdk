import { describe, expect, it } from 'vitest';
import { defineComponent, h, inject } from 'vue';
import { mount } from '@vue/test-utils';
import { FastYokePlugin, FASTYOKE_CLIENT_KEY } from '../src/plugin';
import { makeStubClient } from './helpers';

describe('FastYokePlugin', () => {
  it('provides the client under FASTYOKE_CLIENT_KEY', () => {
    const client = makeStubClient();
    let injected: unknown;
    const Probe = defineComponent({
      setup() {
        injected = inject(FASTYOKE_CLIENT_KEY);
        return () => h('div');
      },
    });
    mount(Probe, {
      global: { plugins: [[FastYokePlugin, { client }]] },
    });
    expect(injected).toMatchObject({ client, ssrSafeRealtime: true });
  });

  it('defaults ssrSafeRealtime to true', () => {
    const client = makeStubClient();
    let injected: { ssrSafeRealtime: boolean } | undefined;
    const Probe = defineComponent({
      setup() {
        injected = inject(FASTYOKE_CLIENT_KEY) as { ssrSafeRealtime: boolean };
        return () => h('div');
      },
    });
    mount(Probe, {
      global: { plugins: [[FastYokePlugin, { client }]] },
    });
    expect(injected?.ssrSafeRealtime).toBe(true);
  });

  it('respects explicit ssrSafeRealtime: false', () => {
    const client = makeStubClient();
    let injected: { ssrSafeRealtime: boolean } | undefined;
    const Probe = defineComponent({
      setup() {
        injected = inject(FASTYOKE_CLIENT_KEY) as { ssrSafeRealtime: boolean };
        return () => h('div');
      },
    });
    mount(Probe, {
      global: { plugins: [[FastYokePlugin, { client, ssrSafeRealtime: false }]] },
    });
    expect(injected?.ssrSafeRealtime).toBe(false);
  });

  it('throws when options.client is missing', () => {
    const App = defineComponent({ setup: () => () => h('div') });
    expect(() => {
      mount(App, {
        global: { plugins: [[FastYokePlugin, {} as never]] },
      });
    }).toThrow(/options.client is required/);
  });
});
