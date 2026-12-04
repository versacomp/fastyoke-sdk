// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { BridgesClient } from '../src/client/bridges';
import type { BridgeSurfaceDto } from '../src/client/bridges';
import { makeConfig, makeMockFetcher, parseQs } from './helpers';

const SURFACE: BridgeSurfaceDto = {
  bridge_id: 'crm-field-service',
  label: 'HVAC Jobs',
  target_entity: 'task',
  link_field: 'customer_id',
  match_field: 'id',
  columns: ['status', 'assigned_tech'],
  action: {
    label: 'Create HVAC Job',
    prefill_fields: ['customer_id'],
  },
};

describe('BridgesClient', () => {
  it('active() calls /api/v1/tenant/bridges/active with entity_name + tenant_id', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: [SURFACE] }]);
    const client = new BridgesClient(makeConfig(fetcher));

    const out = await client.active('customer');

    expect(out).toEqual([SURFACE]);
    expect(requests[0].url).toContain('/api/v1/tenant/bridges/active');
    expect(parseQs(requests[0].url)).toMatchObject({
      entity_name: 'customer',
      tenant_id: 'tenant-1',
    });
  });

  it('active() sends a GET (no body)', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: [] }]);
    const client = new BridgesClient(makeConfig(fetcher));

    await client.active('customer');

    expect(requests[0].method).toBe('GET');
    expect(requests[0].body).toBeUndefined();
  });

  it('spawn() POSTs to /bridges/:id/spawn with subject_id, surface_label, fields', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { json: { record_id: 'er_1', job_id: 'j_1' } },
    ]);
    const client = new BridgesClient(makeConfig(fetcher));

    const out = await client.spawn('crm-field-service', {
      subjectId: 'er_subject',
      surfaceLabel: 'HVAC Jobs',
      fields: { job_type: 'AC repair' },
    });

    expect(out).toEqual({ record_id: 'er_1', job_id: 'j_1' });
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe(
      '/api/v1/tenant/bridges/crm-field-service/spawn',
    );
    expect(requests[0].headers['content-type']).toBe('application/json');
    expect(requests[0].body).toEqual({
      subject_id: 'er_subject',
      surface_label: 'HVAC Jobs',
      fields: { job_type: 'AC repair' },
    });
  });

  it('spawn() URL-encodes a bridge_id that contains special characters', async () => {
    const { fetcher, requests } = makeMockFetcher([
      { json: { record_id: 'er_2', job_id: 'j_2' } },
    ]);
    const client = new BridgesClient(makeConfig(fetcher));

    await client.spawn('crm/field service', {
      subjectId: 'er_x',
      surfaceLabel: 'Test',
      fields: {},
    });

    expect(requests[0].url).toContain(encodeURIComponent('crm/field service'));
  });

  it('active() surfaces non-2xx as ApiError', async () => {
    const { fetcher } = makeMockFetcher([
      { status: 403, json: { error: 'forbidden' } },
    ]);
    const client = new BridgesClient(makeConfig(fetcher));

    await expect(client.active('customer')).rejects.toMatchObject({
      status: 403,
      message: 'forbidden',
    });
  });

  it('spawn() surfaces non-2xx as ApiError', async () => {
    const { fetcher } = makeMockFetcher([
      { status: 404, json: { error: 'bridge not found' } },
    ]);
    const client = new BridgesClient(makeConfig(fetcher));

    await expect(
      client.spawn('missing-bridge', {
        subjectId: 'er_x',
        surfaceLabel: 'Test',
        fields: {},
      }),
    ).rejects.toMatchObject({
      status: 404,
      message: 'bridge not found',
    });
  });

  it('listAdmin() GETs /bridges/admin', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: [] }]);
    const client = new BridgesClient(makeConfig(fetcher));
    await client.listAdmin();
    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toContain('/api/v1/tenant/bridges/admin');
  });

  it('create() POSTs the dto to /bridges/admin', async () => {
    const dto = {
      enabled: true,
      requires_a: 'fastyoke.a',
      requires_b: 'fastyoke.b',
      subject_entity: 'customer',
      target_entity: 'ticket',
      match_key_a: 'email',
      match_key_b: 'customer_email',
      surface_enabled: true,
      create_enabled: false,
      react_enabled: false,
      react_from_state: null,
      react_to_state: null,
      spawn_schema_name: null,
      create_label: null,
      label: 'Tickets',
      prefill: [] as [string, string][],
      columns: ['subject'],
    };
    const { fetcher, requests } = makeMockFetcher([
      { json: { id: 'abr_1', ...dto } },
    ]);
    const client = new BridgesClient(makeConfig(fetcher));
    const out = await client.create(dto);
    expect(out.id).toBe('abr_1');
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('/api/v1/tenant/bridges/admin');
    expect(requests[0].body).toMatchObject({ match_key_a: 'email' });
  });

  it('update() PATCHes /bridges/admin/:id', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: { id: 'abr_1' } }]);
    const client = new BridgesClient(makeConfig(fetcher));
    await client.update('abr_1', {
      enabled: false,
      requires_a: 'a',
      requires_b: 'b',
      subject_entity: 'customer',
      target_entity: 'ticket',
      match_key_a: 'email',
      match_key_b: 'customer_email',
      surface_enabled: true,
      create_enabled: false,
      react_enabled: false,
      react_from_state: null,
      react_to_state: null,
      spawn_schema_name: null,
      create_label: null,
      label: null,
      prefill: [],
      columns: [],
    });
    expect(requests[0].method).toBe('PATCH');
    expect(requests[0].url).toBe('/api/v1/tenant/bridges/admin/abr_1');
  });

  it('remove() DELETEs /bridges/admin/:id (204, no body)', async () => {
    const { fetcher, requests } = makeMockFetcher([{ status: 204, json: {} }]);
    const client = new BridgesClient(makeConfig(fetcher));
    await client.remove('abr_1');
    expect(requests[0].method).toBe('DELETE');
    expect(requests[0].url).toBe('/api/v1/tenant/bridges/admin/abr_1');
  });

  it('preview() GETs /bridges/admin/preview with query params and returns count', async () => {
    const { fetcher, requests } = makeMockFetcher([{ json: { count: 2 } }]);
    const client = new BridgesClient(makeConfig(fetcher));
    const n = await client.preview({
      target_entity: 'ticket',
      match_key_b: 'customer_email',
      value: 'a@x.com',
    });
    expect(n).toBe(2);
    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toContain('/api/v1/tenant/bridges/admin/preview');
    expect(parseQs(requests[0].url)).toMatchObject({
      target_entity: 'ticket',
      match_key_b: 'customer_email',
      value: 'a@x.com',
      tenant_id: 'tenant-1',
    });
  });
});
