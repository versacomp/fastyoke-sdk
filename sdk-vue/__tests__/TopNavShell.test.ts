import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { h } from 'vue';
import TopNavShell from '../src/components/TopNavShell.vue';

describe('<TopNavShell />', () => {
  it('renders nav + default slots', () => {
    const wrapper = mount(TopNavShell, {
      slots: {
        nav: () => h('a', 'Brand'),
        default: () => h('section', 'Page content'),
      },
    });
    expect(wrapper.text()).toContain('Brand');
    expect(wrapper.text()).toContain('Page content');
  });

  it('passes :class through', () => {
    const wrapper = mount(TopNavShell, {
      attrs: { class: 'override' },
    });
    expect(wrapper.find('.fy-shell-top.override').exists()).toBe(true);
  });
});
