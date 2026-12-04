import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import ToggleSwitch from '../src/components/ToggleSwitch.vue';

describe('<ToggleSwitch />', () => {
  it('renders with role="switch" and aria-checked', () => {
    const wrapper = mount(ToggleSwitch, {
      props: { modelValue: false, label: 'Notifications' },
    });
    const root = wrapper.find('[role="switch"]');
    expect(root.exists()).toBe(true);
    expect(root.attributes('aria-checked')).toBe('false');
    expect(wrapper.text()).toContain('Notifications');
  });

  it('emits update:modelValue on click', async () => {
    const wrapper = mount(ToggleSwitch, { props: { modelValue: false } });
    await wrapper.find('button').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]]);
  });

  it('does not emit when disabled', async () => {
    const wrapper = mount(ToggleSwitch, {
      props: { modelValue: false, disabled: true },
    });
    await wrapper.find('button').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
  });

  it('passes :class through to the root element', () => {
    const wrapper = mount(ToggleSwitch, {
      props: { modelValue: true },
      attrs: { class: 'custom-class' },
    });
    expect(wrapper.find('.fy-toggle.custom-class').exists()).toBe(true);
  });
});
