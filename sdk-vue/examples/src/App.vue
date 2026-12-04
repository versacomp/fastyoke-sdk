<script setup lang="ts">
import { ref } from 'vue';
import {
  SmartField,
  EntitySelect,
  ToggleSwitch,
  LeftNavShell,
  FsmViewer,
} from '@fastyoke/sdk-vue';
import type { EntityFieldAnnotation } from '@fastyoke/sdk-core';

const name = ref('Alice');
const qty = ref(3);
const active = ref(true);
const customerId = ref<string | null>(null);

const nameAnnotation: EntityFieldAnnotation = {
  field_key: 'name',
  field_type: 'string',
  label: 'Customer name',
};
const qtyAnnotation: EntityFieldAnnotation = {
  field_key: 'qty',
  field_type: 'number',
  label: 'Quantity',
};
</script>

<template>
  <LeftNavShell theme="demo">
    <template #header><strong>@fastyoke/sdk-vue demo</strong></template>
    <template #nav>
      <p>Section</p>
      <a href="#">Overview</a>
    </template>

    <section style="display: flex; flex-direction: column; gap: 1rem; max-width: 36rem;">
      <SmartField :annotation="nameAnnotation" v-model="name" />
      <SmartField :annotation="qtyAnnotation" v-model="qty" />
      <ToggleSwitch v-model="active" label="Active" />
      <EntitySelect entity-type="customer" v-model="customerId" />
      <FsmViewer schema-name="shipment" current-state="pending" />

      <pre style="background:#f4f4f5;padding:.5rem;border-radius:.375rem;">
name: {{ name }}
qty: {{ qty }}
active: {{ active }}
customerId: {{ customerId }}
      </pre>
    </section>
  </LeftNavShell>
</template>
