// Pairing the iPhone from the web UI (GET /api/mobile/pair, routes/mobile.ts): the link carries the requesting
// person's own token, never someone else's; no person (or an agent) gets nothing; the token is never logged; the
// iPhone listener does not offer the route.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'td-pair-'));
process.env.TASKDESK_DATA = data;
delete process.env.TASKDESK_MOBILE;
const { pairLink, pairReply, mobileToken, mobileTokenFor, mobileHandler, MOBILE_PORT } = await import('./mobile.ts');
const { LOCAL_CTX } = await import('./ctx.ts');
const { reloadPeople } = await import('./people.ts');
const { Router } = await import('./routes/router.ts');
const pairRoute = await import('./routes/mobile.ts');
after(() => fs.rmSync(data, { recursive: true, force: true }));

const HOST = '100.64.0.103';
const person = (id: string) => ({
  id, name: id.toUpperCase(), logins: [`${id}@example.com`], linuxUser: `td-${id}`, admin: false,
  git: { name: id, email: `${id}@example.com` }, gateway: { port: 7400 }, accountOrder: [], allowAgentWake: 'no',
});
function setPeople(on: boolean) {
  const file = path.join(data, 'people.json');
  if (on) fs.writeFileSync(file, JSON.stringify({ people: [person('ann'), person('bob')] }));
  else fs.rmSync(file, { force: true });
  reloadPeople();
}
const ctxOf = (id: string) => ({ person: id, actor: { kind: 'person' as const, person: id } });

/** Runs fn and returns everything it wrote to the console. */
async function captured(fn: () => unknown): Promise<string> {
  let out = '';
  const orig = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  for (const k of Object.keys(orig) as (keyof typeof orig)[]) console[k] = (...a: unknown[]) => void (out += a.map(String).join(' ') + '\n');
  try {
    await fn();
  } finally {
    Object.assign(console, orig);
  }
  return out;
}

/** The route through the router, as the web UI's API calls it. */
async function viaRoute(ctx: Parameters<typeof pairLink>[0], method = 'GET', p = '/api/mobile/pair') {
  const router = new Router();
  pairRoute.register(router);
  const s = http.createServer((req, res) => void router.handle(ctx, req, res, new URL(req.url ?? '/', 'http://localhost')));
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  try {
    const r = await fetch(`http://127.0.0.1:${(s.address() as net.AddressInfo).port}${p}`, { method });
    return { status: r.status, cache: r.headers.get('cache-control'), body: (await r.json()) as Record<string, unknown> };
  } finally {
    s.close();
  }
}

describe('pairing link', () => {
  test('single-user: the shared token with the Tailscale address and the mobile port', () => {
    setPeople(false);
    const r = pairLink(LOCAL_CTX, HOST);
    assert.deepEqual(r, { ok: true, url: `taskdesk://pair?host=${HOST}&port=${MOBILE_PORT}&token=${mobileToken()}`, host: HOST, port: MOBILE_PORT });
  });

  test('multiplayer: each person gets only their own token', () => {
    setPeople(true);
    try {
      const a = pairLink(ctxOf('ann'), HOST);
      const b = pairLink(ctxOf('bob'), HOST);
      assert.ok(a.ok && b.ok);
      assert.equal(new URL(a.url).searchParams.get('token'), mobileTokenFor('ann'));
      assert.equal(new URL(b.url).searchParams.get('token'), mobileTokenFor('bob'));
      assert.notEqual(mobileTokenFor('ann'), mobileTokenFor('bob'));
      assert.ok(!a.url.includes(mobileTokenFor('bob')) && !a.url.includes(mobileToken()));
    } finally {
      setPeople(false);
    }
  });

  test('multiplayer: no person, an agent, an unknown person or a mismatched actor are refused', () => {
    setPeople(true);
    try {
      for (const ctx of [
        LOCAL_CTX,
        { person: null, actor: { kind: 'system' as const } },
        { person: 'ann', actor: { kind: 'agent' as const, taskId: 't1', person: 'ann' } },
        ctxOf('eve'),
        { person: 'ann', actor: { kind: 'person' as const, person: 'bob' } },
      ]) {
        const r = pairLink(ctx, HOST);
        assert.equal(r.ok, false, JSON.stringify(ctx));
        assert.equal(!r.ok && r.status, 403);
      }
      assert.ok(!fs.existsSync(path.join(data, 'mobile-tokens', 'eve')));
    } finally {
      setPeople(false);
    }
  });

  test('no Tailscale address, or the listener is off: an error, no link', () => {
    setPeople(false);
    assert.deepEqual(pairLink(LOCAL_CTX, null), { ok: false, status: 503, error: 'Tailscale is not running on this machine, so the phone cannot reach it.' });
    assert.equal(pairLink(LOCAL_CTX, '192.168.1.5').ok, false);
    process.env.TASKDESK_MOBILE = '0';
    try {
      const r = pairLink(LOCAL_CTX, HOST);
      assert.equal(!r.ok && r.status, 409);
    } finally {
      delete process.env.TASKDESK_MOBILE;
    }
  });

  test('the route: the person\'s link, not cached; refused without a person; the token never logged', async () => {
    process.env.TASKDESK_MOBILE_HOST = HOST;
    setPeople(true);
    try {
      let ann: Awaited<ReturnType<typeof viaRoute>> | undefined;
      let nobody: Awaited<ReturnType<typeof viaRoute>> | undefined;
      const log = await captured(async () => {
        ann = await viaRoute(ctxOf('ann'));
        nobody = await viaRoute(LOCAL_CTX);
        await viaRoute(ctxOf('bob'));
      });
      assert.equal(ann?.status, 200);
      assert.equal(ann?.cache, 'no-store');
      assert.deepEqual(ann?.body, { url: `taskdesk://pair?host=${HOST}&port=${MOBILE_PORT}&token=${mobileTokenFor('ann')}`, host: HOST, port: MOBILE_PORT, mesh: false });
      assert.equal(nobody?.status, 403);
      assert.deepEqual(nobody?.body, { error: 'Forbidden' });
      for (const t of [mobileTokenFor('ann'), mobileTokenFor('bob'), mobileToken()]) assert.ok(!log.includes(t), 'a token in the log');
      // Only GET on exactly /api/mobile/pair.
      assert.equal((await viaRoute(ctxOf('ann'), 'POST')).status, 404);
      assert.equal((await viaRoute(ctxOf('ann'), 'GET', '/api/mobile/pair/x')).status, 404);
    } finally {
      delete process.env.TASKDESK_MOBILE_HOST;
      setPeople(false);
    }
  });

  test('pairReply: the Taskdesk network pairs without Tailscale; refusals stay refusals', () => {
    const link = { ok: true as const, url: 'taskdesk://pair?host=100.64.0.1&port=5272&token=t', host: '100.64.0.1', port: 5272 };
    const noTs = { ok: false as const, status: 503, error: 'Tailscale is not running on this machine, so the phone cannot reach it.' };
    const forbidden = { ok: false as const, status: 403, error: 'Forbidden' };
    const off = { ok: false as const, status: 409, error: 'off' };
    assert.deepEqual(pairReply(link, false), { status: 200, body: { url: link.url, host: link.host, port: 5272, mesh: false } });
    // Both networks: the link stays, and the web offers the phone join code first.
    assert.deepEqual(pairReply(link, true), { status: 200, body: { url: link.url, host: link.host, port: 5272, mesh: true } });
    // Taskdesk network only: no 503, no link and no token.
    assert.deepEqual(pairReply(noTs, true), { status: 200, body: { mesh: true } });
    assert.deepEqual(pairReply(noTs, false), { status: 503, body: { error: noTs.error } });
    assert.deepEqual(pairReply(forbidden, true), { status: 403, body: { error: 'Forbidden' } });
    assert.deepEqual(pairReply(off, true), { status: 409, body: { error: 'off' } });
  });

  test('the route on a Taskdesk network server without Tailscale: mesh, no token', async () => {
    process.env.TASKDESK_MOBILE_HOST = 'not-tailscale';
    process.env.TASKDESK_MESH_CONTROL = 'https://mesh.example.com';
    process.env.TASKDESK_MESH_NAME = 'taskdesk.mesh.internal';
    setPeople(true);
    try {
      const ann = await viaRoute(ctxOf('ann'));
      assert.equal(ann.status, 200);
      assert.deepEqual(ann.body, { mesh: true });
      assert.equal((await viaRoute(LOCAL_CTX)).status, 403);
    } finally {
      delete process.env.TASKDESK_MOBILE_HOST;
      delete process.env.TASKDESK_MESH_CONTROL;
      delete process.env.TASKDESK_MESH_NAME;
      setPeople(false);
    }
  });

  test('the iPhone listener does not offer it', async () => {
    setPeople(true);
    let called = 0;
    const s = http.createServer(
      mobileHandler(
        (_ctx, _req, res) => {
          called++;
          res.end('{}');
        },
        (_req, res) => res.end(),
        async () => undefined,
      ),
    );
    await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    try {
      const r = await fetch(`http://127.0.0.1:${(s.address() as net.AddressInfo).port}/api/mobile/pair`, { headers: { authorization: `Bearer ${mobileTokenFor('bob')}` } });
      assert.equal(r.status, 404);
      assert.equal(called, 0);
    } finally {
      s.close();
      setPeople(false);
    }
  });
});
