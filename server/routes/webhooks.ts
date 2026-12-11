// Incoming webhooks: Settings management (/api/webhooks) and public trigger endpoint (POST /webhook/<token>).
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import type { Ctx } from '../ctx.ts';
import { ctxPerson, insideHome, personHome } from '../authz.ts';
import { isServer, publicHosts } from '../mode.ts';
import { getPerson, isMultiplayer } from '../people.ts';
import { asPerson } from '../settings.ts';
import {
  WEBHOOK_BODY_LIMIT,
  WEBHOOK_PREFIX,
  checkWebhookRateLimit,
  createWebhook,
  extractWebhookToken,
  formatWebhookPrompt,
  hasAnyWebhooks,
  listWebhooks,
  parseWebhookPayload,
  recordWebhookUse,
  revokeWebhook,
  updateWebhook,
  verifyWebhookToken,
  webhookTaskNote,
} from '../webhooks.ts';
import { allowedHost, expandHome, json, readBody, requestHost, route, type Router } from './router.ts';
import { replyTaskFromWebhook, startTaskFromWebhook } from './tasks.ts';

const byAgent = (ctx: Ctx) => ctx.actor.kind === 'agent' || !!ctx.via;

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', 'taskdesk.localhost']);

/** Base URL shown in Settings when copying a webhook URL. */
export function webhookBaseUrl(req: http.IncomingMessage): string {
  const pub = publicHosts().find((h) => !h.endsWith('.mesh.internal'));
  if (isServer() && pub) return `https://${pub}`;
  const host = requestHost(req);
  if (host && !LOCAL_HOSTS.has(host.toLowerCase())) return `https://${host}`;
  const rawHost = typeof req.headers.host === 'string' && req.headers.host.trim() ? req.headers.host.trim() : '127.0.0.1:5270';
  return `http://${rawHost}`;
}

async function readRawBody(req: http.IncomingMessage, limit: number): Promise<{ ok: true; raw: string } | { ok: false; status: 413; error: string }> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > limit) {
      req.resume();
      return { ok: false, status: 413, error: `Webhook payload exceeds ${limit} bytes.` };
    }
    chunks.push(buf);
  }
  return { ok: true, raw: Buffer.concat(chunks).toString('utf8') };
}

export type WebhookDispatchDeps = {
  startTask?: typeof startTaskFromWebhook;
  replyTask?: typeof replyTaskFromWebhook;
};

/** Handles `POST /webhook/<token>` (and `POST /webhook` with `Authorization: Bearer <token>`). */
export async function handleIncomingWebhook(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
  deps: WebhookDispatchDeps = {},
): Promise<void> {
  res.setHeader('cache-control', 'no-store');
  if (!allowedHost(req)) {
    json(res, 403, { error: 'Forbidden' });
    return;
  }
  if ((req.method ?? 'GET') !== 'POST') {
    res.writeHead(405, { 'content-type': 'application/json', allow: 'POST', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ error: 'Method not allowed. Use POST.' }));
    return;
  }
  if (!hasAnyWebhooks()) {
    json(res, 404, { error: 'Not found' });
    return;
  }
  const token = extractWebhookToken(url.pathname, typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  const rec = token ? verifyWebhookToken(token) : null;
  if (!rec) {
    json(res, 404, { error: 'Not found' });
    return;
  }
  if (isMultiplayer() && (!rec.person || !getPerson(rec.person))) {
    json(res, 404, { error: 'Not found' });
    return;
  }

  const rl = checkWebhookRateLimit(rec.id);
  if (!rl.ok) {
    res.writeHead(429, {
      'content-type': 'application/json',
      'retry-after': String(rl.retryAfterSeconds),
      'cache-control': 'no-store',
    });
    res.end(JSON.stringify({ error: 'Rate limit exceeded. Try again later.' }));
    return;
  }

  const bodyRes = await readRawBody(req, WEBHOOK_BODY_LIMIT);
  if (!bodyRes.ok) {
    json(res, bodyRes.status, { error: bodyRes.error });
    return;
  }

  const parsed = parseWebhookPayload(bodyRes.raw, String(req.headers['content-type'] ?? 'application/json'));
  if (!parsed.ok) {
    json(res, 400, { error: parsed.error });
    return;
  }

  const payload = parsed.payload;
  const prompt = formatWebhookPrompt(rec.name, payload);
  const ctx: Ctx = { person: rec.person, actor: { kind: 'system' } };
  const startTask = deps.startTask ?? startTaskFromWebhook;
  const replyTask = deps.replyTask ?? replyTaskFromWebhook;

  const result = await asPerson(rec.person, async () => {
    if (payload.taskId) {
      if (!rec.allowReply) {
        return { status: 403, body: { error: 'This webhook is not allowed to reply to existing tasks.' } };
      }
      return replyTask(ctx, payload.taskId, { prompt, webhookName: rec.name });
    }
    return startTask(ctx, {
      title: payload.title,
      prompt,
      cwd: payload.cwd ?? rec.cwd,
      note: webhookTaskNote(rec.name, payload.source),
      webhookName: rec.name,
    });
  });

  if (result.status < 400) recordWebhookUse(rec.id);
  json(res, result.status, result.body);
}

/** Registers authenticated management routes `/api/webhooks` and `/api/webhooks/:id`. */
export function register(router: Router) {
  router.add(async (ctx, req, res, url) => {
    const { parts, method } = route(req, url);
    if (parts[0] !== 'api' || parts[1] !== 'webhooks') return false;

    if (parts.length === 2 && method === 'GET') {
      if (byAgent(ctx)) return json(res, 403, { error: 'Only the person can view incoming webhooks (Settings › Webhooks).' });
      return json(res, 200, { webhooks: listWebhooks(ctx.person), baseUrl: webhookBaseUrl(req) });
    }

    if (parts.length === 2 && method === 'POST') {
      if (byAgent(ctx)) return json(res, 403, { error: 'Only the person can create an incoming webhook (Settings › Webhooks).' });
      const body = await readBody(req);
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) return json(res, 400, { error: 'Give the webhook a name.' });

      let cwd: string | undefined;
      if (typeof body.cwd === 'string' && body.cwd.trim()) {
        const me = ctxPerson(ctx);
        const home = me ? personHome(me) : os.homedir();
        const resolved = expandHome(body.cwd.trim(), home);
        if (me && !insideHome(me, resolved)) return json(res, 400, { error: 'Pick a folder in your home folder.' });
        let isDir = false;
        try {
          isDir = fs.statSync(resolved).isDirectory();
        } catch {
          isDir = false;
        }
        if (!isDir) return json(res, 400, { error: 'This folder does not exist.' });
        cwd = resolved;
      }

      try {
        const { webhook, token } = createWebhook(ctx.person, { name, cwd, allowReply: body.allowReply === true });
        const urlStr = `${webhookBaseUrl(req)}${WEBHOOK_PREFIX}${token}`;
        return json(res, 201, { webhook, token, url: urlStr });
      } catch (e) {
        return json(res, 400, { error: (e as Error).message });
      }
    }

    if (parts.length === 3 && method === 'PATCH') {
      if (byAgent(ctx)) return json(res, 403, { error: 'Only the person can change an incoming webhook (Settings › Webhooks).' });
      const id = decodeURIComponent(parts[2]);
      const body = await readBody(req);
      if (typeof body.allowReply !== 'boolean') return json(res, 400, { error: 'Field "allowReply" must be true or false.' });
      const webhook = updateWebhook(ctx.person, id, { allowReply: body.allowReply });
      if (!webhook) return json(res, 404, { error: 'Webhook not found.' });
      return json(res, 200, { webhook });
    }

    if (parts.length === 3 && method === 'DELETE') {
      if (byAgent(ctx)) return json(res, 403, { error: 'Only the person can revoke an incoming webhook (Settings › Webhooks).' });
      const id = decodeURIComponent(parts[2]);
      if (!revokeWebhook(ctx.person, id)) return json(res, 404, { error: 'Webhook not found.' });
      return json(res, 200, { ok: true });
    }

    return false;
  });
}
