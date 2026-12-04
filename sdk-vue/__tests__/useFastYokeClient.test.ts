import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { useFastYokeClient } from '../src/composables/useFastYokeClient';
import { makeStubClient, mountWithPlugin } from './helpers';

describe('useFastYokeClient', () => {
  it('returns the FastYokeClient under FastYokePlugin', () => {
    const stub = makeStubClient();
    const { result } = mountWithPlugin(() => useFastYokeClient(), {
      client: stub,
    });
    expect(result).toBe(stub);
  });

  it('throws a friendly error when the plugin is missing', () => {
    const App = defineComponent({
      setup() {
        useFastYokeClient();
        return () => h('div');
      },
    });
    expect(() => mount(App)).toThrow(/forget `app.use\(FastYokePlugin/);
  });
});
