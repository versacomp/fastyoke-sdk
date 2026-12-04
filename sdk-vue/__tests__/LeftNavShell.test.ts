import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { h } from 'vue';
import LeftNavShell from '../src/components/LeftNavShell.vue';

describe('<LeftNavShell />', () => {
  it('renders default + nav slots', () => {
    const wrapper = mount(LeftNavShell, {
      slots: {
        nav: () => h('a', 'Home'),
        default: () => h('p', 'Main content'),
      },
    });
    expect(wrapper.text()).toContain('Home');
    expect(wrapper.text()).toContain('Main content');
  });

  it('skips header + footer slots when not provided', () => {
    const wrapper = mount(LeftNavShell);
    expect(wrapper.find('.fy-shell-left__header').exists()).toBe(false);
    expect(wrapper.find('.fy-shell-left__footer').exists()).toBe(false);
  });

  it('applies data-theme attribute', () => {
    const wrapper = mount(LeftNavShell, {
      props: { theme: 'compact-dark' },
    });
    expect(wrapper.find('[data-theme="compact-dark"]').exists()).toBe(true);
  });

  it('passes :class through', () => {
    const wrapper = mount(LeftNavShell, {
      attrs: { class: 'override' },
    });
    expect(wrapper.find('.fy-shell-left.override').exists()).toBe(true);
  });
});
