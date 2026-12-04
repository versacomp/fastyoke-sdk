import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import SmartField from '../src/components/SmartField.vue';
import type { EntityFieldAnnotation } from '@fastyoke/sdk-core';

function mountField(
  annotation: EntityFieldAnnotation,
  modelValue: unknown = '',
  attrs: Record<string, unknown> = {},
) {
  return mount(SmartField, {
    props: { annotation, modelValue, ...attrs },
  });
}

describe('<SmartField />', () => {
  it('renders a <textarea> for longtext', () => {
    const wrapper = mountField({
      field_key: 'notes',
      field_type: 'longtext',
      label: 'Notes',
    });
    expect(wrapper.find('textarea').exists()).toBe(true);
    expect(wrapper.text()).toContain('Notes');
  });

  it('renders a <select> for enum with options', () => {
    const wrapper = mountField(
      {
        field_key: 'status',
        field_type: 'enum',
        options_json: [
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ],
      },
      'a',
    );
    const options = wrapper.findAll('option');
    expect(options.map((o) => o.text())).toEqual(['Alpha', 'Beta']);
  });

  it('renders type="number" for number and emits numeric on input', async () => {
    const wrapper = mountField(
      { field_key: 'qty', field_type: 'number' },
      0,
    );
    const input = wrapper.find('input');
    expect(input.attributes('type')).toBe('number');
    await input.setValue('5');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([5]);
  });

  it('renders a checkbox for boolean and emits boolean', async () => {
    const wrapper = mountField(
      { field_key: 'active', field_type: 'boolean' },
      false,
    );
    const input = wrapper.find('input');
    expect(input.attributes('type')).toBe('checkbox');
    await input.setValue(true);
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([true]);
  });

  it('renders type="datetime-local" for timestamp', () => {
    const wrapper = mountField(
      { field_key: 'ship_by', field_type: 'timestamp' },
      '2026-05-13T10:00',
    );
    expect(wrapper.find('input').attributes('type')).toBe('datetime-local');
  });

  it('falls back to text input for unknown / fsm_state_ref types', () => {
    const wrapper = mountField(
      { field_key: 'ref', field_type: 'fsm_state_ref' },
      'hi',
    );
    const input = wrapper.find('input');
    expect(input.attributes('type')).toBe('text');
    expect((input.element as HTMLInputElement).value).toBe('hi');
    // data-field-type preserves the original annotation type for styling.
    expect(wrapper.find('[data-field-type="fsm_state_ref"]').exists()).toBe(true);
  });

  it('applies density class', () => {
    const wrapper = mountField(
      { field_key: 'a', field_type: 'string' },
      '',
      { density: 'compact' },
    );
    expect(wrapper.find('.fy-field--compact').exists()).toBe(true);
  });

  it('sets disabled when disabled=true', () => {
    const wrapper = mountField(
      { field_key: 'a', field_type: 'string' },
      '',
      { disabled: true },
    );
    expect(wrapper.find('input').attributes('disabled')).toBeDefined();
  });
});
