import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import type { PagedEntityResponse } from '@fastyoke/sdk-core';
import EntitySelect from '../src/components/EntitySelect.vue';
import { FastYokePlugin } from '../src/plugin';
import { fakeEntity, makeStubClient } from './helpers';

/**
 * Build a `PagedEntityResponse` envelope around an array of rows.
 * Mirrors the real backend paging shape (`records`, `total`, `page`,
 * `page_size`) so the component code path that reads `.records`
 * exercises the real contract.
 */
function pagedOf(
  records: ReturnType<typeof fakeEntity>[],
): PagedEntityResponse {
  return {
    records,
    total: records.length,
    page: 1,
    page_size: records.length,
  };
}

describe('<EntitySelect />', () => {
  it('renders one <option> per entity returned by list()', async () => {
    const stub = makeStubClient();
    stub.entities.list = vi.fn().mockResolvedValue(
      pagedOf([
        fakeEntity({ id: 'ent_a', data_payload: { name: 'Alice' } }),
        fakeEntity({ id: 'ent_b', data_payload: { name: 'Bob' } }),
      ]),
    );

    const wrapper = mount(EntitySelect, {
      props: { entityType: 'customer', modelValue: null },
      global: {
        plugins: [[FastYokePlugin, { client: stub, ssrSafeRealtime: true }]],
      },
    });
    await flushPromises();

    expect(stub.entities.list).toHaveBeenCalledWith('customer', undefined);
    const opts = wrapper.findAll('option');
    expect(opts).toHaveLength(3); // placeholder + 2 entities
    expect(opts[0].text()).toBe('— select —');
    expect(opts[1].text()).toBe('Alice');
    expect(opts[2].text()).toBe('Bob');
  });

  it('emits update:modelValue on change', async () => {
    const stub = makeStubClient();
    stub.entities.list = vi.fn().mockResolvedValue(
      pagedOf([fakeEntity({ id: 'ent_a', data_payload: { name: 'Alice' } })]),
    );

    const wrapper = mount(EntitySelect, {
      props: { entityType: 'customer', modelValue: null },
      global: {
        plugins: [[FastYokePlugin, { client: stub, ssrSafeRealtime: true }]],
      },
    });
    await flushPromises();

    const select = wrapper.find('select');
    await select.setValue('ent_a');
    expect(wrapper.emitted('update:modelValue')).toEqual([['ent_a']]);
  });

  it('emits null when the placeholder is chosen', async () => {
    const stub = makeStubClient();
    stub.entities.list = vi.fn().mockResolvedValue(
      pagedOf([fakeEntity({ id: 'ent_a', data_payload: { name: 'Alice' } })]),
    );

    const wrapper = mount(EntitySelect, {
      props: { entityType: 'customer', modelValue: 'ent_a' },
      global: {
        plugins: [[FastYokePlugin, { client: stub, ssrSafeRealtime: true }]],
      },
    });
    await flushPromises();

    const select = wrapper.find('select');
    await select.setValue('');
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]]);
  });

  it('shows an error message when list() rejects', async () => {
    const stub = makeStubClient();
    stub.entities.list = vi.fn().mockRejectedValue(new Error('boom'));

    const wrapper = mount(EntitySelect, {
      props: { entityType: 'customer', modelValue: null },
      global: {
        plugins: [[FastYokePlugin, { client: stub, ssrSafeRealtime: true }]],
      },
    });
    await flushPromises();

    const err = wrapper.find('.fy-entity-select__error');
    expect(err.exists()).toBe(true);
    expect(err.text()).toBe('boom');
  });

  it('falls back to entity id when data_payload[displayField] is missing', async () => {
    const stub = makeStubClient();
    // Entity has an empty data_payload — no `name` key, so label must
    // fall back to the entity id.
    stub.entities.list = vi.fn().mockResolvedValue(
      pagedOf([fakeEntity({ id: 'ent_naked', data_payload: {} })]),
    );

    const wrapper = mount(EntitySelect, {
      props: { entityType: 'customer', modelValue: null },
      global: {
        plugins: [[FastYokePlugin, { client: stub, ssrSafeRealtime: true }]],
      },
    });
    await flushPromises();

    const opts = wrapper.findAll('option');
    expect(opts).toHaveLength(2);
    expect(opts[1].text()).toBe('ent_naked');
  });
});
