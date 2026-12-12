// Pairing the phone app (iPhone and Android) from the web UI (no Mac, no SSH): the person's own pairing link for a QR code.
//   GET /api/mobile/pair   → { url, host, port, mesh }: taskdesk://pair?host=<Tailscale IPv4>&port=<mobile port>&token=…
//                            On a server of the Taskdesk network without Tailscale: { mesh: true } (no link), and ⇧I
//                            shows the phone join code of POST /api/mesh/join instead (pairReply in mobile.ts).
// Only on the web UI's listeners with their identity checks (identity.ts); the iPhone listener (mobile.ts) does not
// allow it. Multiplayer: only a person, only their own token. Never logged, never cached.
import type { Router } from './router.ts';
import { route } from './router.ts';
import { pairLink, pairReply } from '../mobile.ts';
import { meshConfig } from '../mesh.ts';

export function register(router: Router) {
  router.add((ctx, req, res, url) => {
    const { parts, method } = route(req, url);
    if (parts[0] !== 'api' || parts[1] !== 'mobile' || parts[2] !== 'pair' || parts.length !== 3 || method !== 'GET') return false;
    const r = pairReply(pairLink(ctx), !!meshConfig());
    res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(r.body));
    return true;
  });
}
