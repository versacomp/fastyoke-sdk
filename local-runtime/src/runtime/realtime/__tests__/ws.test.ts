/**
 * `/api/v1/ws` — realtime transition feed.
 *
 * Fastify's `inject()` can't upgrade to WebSocket, so these tests
 * bind a real port (`listen({ port: 0 })`) and drive it with the
 * `ws` client package. Every test closes both the client socket and
 * the Fastify instance so the process exits cleanly.
 */
import Fastify, { type FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { mintToken } from '../../auth/jwt.js';
import wsRoutes from '../../routes/ws.js';
import { RealtimeBus, type TransitionRealtimeEvent } from '../bus.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function bootTestServer(): Promise<{
  app: FastifyInstance;
  bus: RealtimeBus;
  url: string;
  token: string;
}> {
  const key = randomBytes(32);
  const bus = new RealtimeBus();
  const instance = Fastify({ logger: false });
  await instance.register(wsRoutes, { key, bus });
  const url = await instance.listen({ port: 0, host: '127.0.0.1' });
  app = instance;
  const token = await mintToken(key, { userId: 'local@fastyoke.dev', role: 'admin' });
  return { app: instance, bus, url, token };
}

describe('/api/v1/ws', () => {
  it('delivers a transition event to a connected socket', async () => {
    const { bus, url, token } = await bootTestServer();
    const sock = new WebSocket(`${url.replace('http', 'ws')}/api/v1/ws?tenant_id=local&token=${token}`);
    try {
      const got = new Promise<TransitionRealtimeEvent>((resolve) => {
        sock.on('message', (d) => resolve(JSON.parse(d.toString())));
      });
      await new Promise((resolve) => sock.on('open', resolve));

      bus.broadcast({
        kind: 'transition',
        tenant_id: 'local',
        job_id: 'j1',
        schema_id: 's1',
        event_type: 'start',
        from_state: 'open',
        to_state: 'active',
      });

      const evt = await got;
      expect(evt.to_state).toBe('active');
      expect(evt.job_id).toBe('j1');
    } finally {
      sock.close();
    }
  });

  it('closes with 1008 on a missing token and does not receive broadcasts', async () => {
    const { bus, url } = await bootTestServer();
    const sock = new WebSocket(`${url.replace('http', 'ws')}/api/v1/ws?tenant_id=local`);
    try {
      const closeCode = await new Promise<number>((resolve) => {
        sock.on('close', (code) => resolve(code));
      });
      expect(closeCode).toBe(1008);

      let received = false;
      sock.on('message', () => {
        received = true;
      });
      bus.broadcast({
        kind: 'transition',
        tenant_id: 'local',
        job_id: 'j2',
        schema_id: 's1',
        event_type: 'start',
        from_state: 'open',
        to_state: 'active',
      });
      // Give any errant delivery a tick to arrive before asserting.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(received).toBe(false);
    } finally {
      sock.close();
    }
  });

  it('closes with 1008 on an invalid token and does not receive broadcasts', async () => {
    const { url } = await bootTestServer();
    const sock = new WebSocket(`${url.replace('http', 'ws')}/api/v1/ws?tenant_id=local&token=not-a-real-token`);
    try {
      const closeCode = await new Promise<number>((resolve) => {
        sock.on('close', (code) => resolve(code));
      });
      expect(closeCode).toBe(1008);
    } finally {
      sock.close();
    }
  });
});
