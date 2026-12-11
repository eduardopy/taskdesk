// Logins (multiplayer): the person's connector logins and stored keys, from any device (server/logins.ts).
//   GET  /api/logins            the page: connectors, keys (names only), what is broken
//   GET  /api/logins/summary    { broken } for a badge (the last state; read once if there is none)
//   POST /api/logins/login      { name, app?, redirect? } → { url }: the provider's sign-in; app: it ends in the iPhone app (a
//                               Google account: Taskdesk's own page /oauth/google/<name>, googlesignin.ts); redirect: the
//                               desktop app's loopback listener (http://127.0.0.1:<port>/oauth/cb), used only when the
//                               server has no public name (then the answer has loopback: true)
//   POST /api/logins/finish     { name, url } → { ok, error? }: the desktop app hands over what its listener got
//   POST /api/logins/check      { connector } | { service, name } → the check, and the page again
//   POST /api/logins/secret       { service, name, value } → stores it (value on the kit's stdin), checks it
//   POST /api/logins/vault-client { provider, clientId? } → admin sets or clears the server's protected-account OAuth client
// Single-user Taskdesk has no per-person kit: { available: false }.
import { actingPerson, isAdmin } from '../authz.ts';
import type http from 'node:http';
import type { Router } from './router.ts';
import { json, readBody, route } from './router.ts';
import type { Ctx } from '../ctx.ts';
import { getPerson, isMultiplayer, type Person } from '../people.ts';
import { KitError, checkConnector, checkSecretItem, loginFinish, loginStart, setSecretItem } from '../kit.ts';
import { gatewayRedirect, loopbackCallback, takeSignin } from '../oauthcallback.ts';
import { lastLogins, markAppLogin, refreshLogins } from '../logins.ts';
import { forgetPersonServers } from '../mcp.ts';
import { NO_SIGNIN_HOST, publicHost, signinRedirect } from './connectors.ts';
import { googleTicket } from '../googlesignin.ts';
import { setVaultClient, vaultClientsState } from '../vault.ts';

function me(ctx: Ctx): Person | null {
  if (!isMultiplayer()) return null;
  return actingPerson(ctx) ?? null;
}
const fail = (res: http.ServerResponse, e: unknown) => json(res, e instanceof KitError && e.code === null ? 400 : 502, { error: e instanceof Error ? e.message : String(e) });
const page = async (p: Person, ctx: Ctx) => ({ available: true, ...(await refreshLogins(p, { notify: false })), vaultClients: { canEdit: isAdmin(ctx), ...vaultClientsState() } });

export function register(router: Router) {
  router.add(async (ctx, req, res, url) => {
    const { parts, method } = route(req, url);
    if (parts[0] !== 'api' || parts[1] !== 'logins' || parts.length > 3) return false;
    if (!isMultiplayer()) return json(res, 200, { available: false, connectors: [], secrets: [], broken: [] });
    const p = me(ctx);
    if (!p) return json(res, 403, { error: 'Forbidden' });
    const what = parts[2];
    try {
      if (!what && method === 'GET') return json(res, 200, await page(p, ctx));
      if (what === 'summary' && method === 'GET') {
        const l = lastLogins(p.id) ?? (await refreshLogins(p, { notify: false }));
        return json(res, 200, { broken: l.broken.length, at: l.at });
      }
      // GET /api/logins/redirect?name=: where a sign-in of this connector comes back to (an OAuth app of the person's
      // own must name it). The same host the sign-in itself uses (publicHost), so both always match.
      if (what === 'redirect' && method === 'GET') {
        const host = publicHost(req);
        const redirect = host ? gatewayRedirect(host, p.id, url.searchParams.get('name') ?? '') : null;
        if (!redirect) return json(res, 400, { error: host ? 'No such connector name.' : NO_SIGNIN_HOST });
        return json(res, 200, { redirect });
      }
      if (what === 'login' && method === 'POST') {
        const body = await readBody(req);
        const name = String(body.name ?? '');
        // A Google account the kit keeps (googlesignin.ts): the server signs in itself in the person's browser; the
        // sign-in's own redirect (localhost) is out of reach for a phone.
        const row = (lastLogins(p.id) ?? (await refreshLogins(p, { notify: false }))).connectors.find((c) => c.name === name);
        if (row?.group === 'account' && row.canLogin && row.email) {
          const host = publicHost(req);
          if (!host) return json(res, 400, { error: NO_SIGNIN_HOST });
          const t = googleTicket(p.id, name, row.email);
          if (body.app === true) markAppLogin(p.id, name);
          return json(res, 200, { url: `https://${host}/oauth/google/${encodeURIComponent(name)}?t=${t}`, ...(body.app === true ? { callbackScheme: 'taskdesk' } : {}) });
        }
        const to = signinRedirect(req, p.id, name, body.redirect);
        if ('error' in to) return json(res, 400, to);
        const r = await loginStart(p, name, to.redirect);
        if (body.app === true) markAppLogin(p.id, name);
        return json(res, 200, { ...r, ...(to.loopback ? { loopback: true } : {}), ...(body.app === true ? { callbackScheme: 'taskdesk' } : {}) });
      }
      // The desktop app's loopback listener got the provider's answer: only for a sign-in started for this person and
      // connector (takeSignin, single use, 15 min); the kit then checks the state and its PKCE verifier again.
      if (what === 'finish' && method === 'POST') {
        const body = await readBody(req);
        const name = String(body.name ?? '');
        const cb = loopbackCallback(String(body.url ?? ''));
        if (!cb || !takeSignin(cb, p.id, name)) return json(res, 403, { error: 'This sign-in is not yours or has expired. Start it again in Taskdesk.' });
        const r = await loginFinish(p, name, cb);
        forgetPersonServers(p.id);
        void refreshLogins(p, { notify: false }).catch(() => {});
        return json(res, 200, { ok: r.ok, ...(r.error ? { error: r.error } : {}) });
      }
      if (what === 'check' && method === 'POST') {
        const body = await readBody(req);
        if (typeof body.connector === 'string') {
          const r = await checkConnector(p, body.connector);
          return json(res, 200, { result: r, ...(await page(p, ctx)) });
        }
        const r = await checkSecretItem(p, String(body.service ?? ''), String(body.name ?? ''));
        return json(res, 200, { result: r, ...(await page(p, ctx)) });
      }
      if (what === 'secret' && method === 'POST') {
        const body = await readBody(req, 128 * 1024);
        const service = String(body.service ?? '');
        const name = String(body.name ?? '');
        await setSecretItem(p, service, name, typeof body.value === 'string' ? body.value : '');
        forgetPersonServers(p.id);
        // A check right away when one is known (no value in the answer either way).
        const r = await checkSecretItem(p, service, name).catch(() => null);
        return json(res, 200, { ok: true, ...(r ? { result: r } : {}), ...(await page(p, ctx)) });
      }
      if (what === 'vault-client' && method === 'POST') {
        if (!isAdmin(ctx)) return json(res, 403, { error: 'Only an admin can change the server OAuth client.' });
        const body = await readBody(req);
        try {
          setVaultClient(body.provider, body.clientId ?? null);
        } catch (e) {
          return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
        }
        return json(res, 200, { ok: true, ...(await page(p, ctx)) });
      }
    } catch (e) {
      return fail(res, e);
    }
    return false;
  });
}
