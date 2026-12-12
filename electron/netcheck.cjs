// Is this computer offline, or only the Taskdesk server? A browser's "online" flag (and Electron's net.isOnline) only
// says that some network interface is up: a Wi-Fi without internet, a hotel sign-in page or a broken DNS all count as
// online. So when the server does not answer, the desktop app looks for itself, the way operating systems do:
//   network  an interface is up (net.isOnline)
//   dns      names resolve: on Windows and Linux a query straight to the configured DNS servers (c-ares, not the OS
//            cache, which answers from memory offline); on macOS through the system resolver (dnsMode, #1307)
//   internet an HTTP request to a connectivity check page returns its empty 204 (a sign-in page answers with something
//            else, which is how macOS, Windows, Android and ChromeOS find captive portals)
//   ping     ICMP to 1.1.1.1 (by IP, so it works without DNS; some networks block it, so it only decides with the rest)
//   server   the Taskdesk server answers, and if not, exactly why: Tailscale off (no tailnet address here), its name
//            does not resolve, no route (timeout), refused, certificate, an HTTP error, the Taskdesk network's helper
// It runs only while the server does not answer (web/App.tsx asks through preload's netCheck, main.cjs for its offline
// page), at most every few seconds, and sends nothing but these requests. Tests: netcheck.test.cjs.

const { t: L } = require('./i18n.cjs');

const CHECK_HOST = 'connectivitycheck.gstatic.com';
const CHECK_URL = `http://${CHECK_HOST}/generate_204`;
const PING_IP = '1.1.1.1';
const TIMEOUT_MS = 3000;

/** The verdict from the results (true / false / null = not run). Pure. */
function verdictOf({ network, dns, internet, ping, server }) {
  if (server === true) return 'ok';
  if (network === false) return 'offline';
  if (internet === 'portal') return 'portal';
  // The HTTP check needs a name, so a DNS failure fails it too: ping by IP tells a dead DNS from a dead line.
  if (dns === false && ping === true) return 'dns';
  if (internet === true || ping === true) return 'server';
  return 'nointernet';
}

const TITLES = {
  ok: 'Live connection lost',
  offline: 'You are offline',
  nointernet: 'No internet',
  dns: 'DNS does not work',
  portal: 'This Wi-Fi wants you to sign in',
};

const HINTS = {
  ok: 'The server answers; the live connection comes back by itself.',
  offline: 'No network is connected.',
  nointernet: 'You are on a network, but it does not reach the internet.',
  dns: 'The internet answers, but names do not resolve. Try another network or DNS server.',
  portal: 'Open a web page in your browser to sign in to this network.',
};

/** Why the server failed while the internet works: one title and hint per reason (probeServer's `reason`). */
const SERVER = {
  tailscale: ['Tailscale is off on this computer', 'The server is on your tailnet. Turn Tailscale on and Taskdesk connects by itself.'],
  name: ['The server’s name does not resolve', 'Check the server address, or that Tailscale (or your VPN) is connected.'],
  timeout: ['The server does not answer', 'There is no route to it: Tailscale or the VPN is not connected, or the server is down.'],
  refused: ['The server refuses the connection', 'The machine is up, but Taskdesk is not running on it.'],
  tls: ['Secure connection to the server failed', 'Its certificate is not valid for this address.'],
  http: ['The server has a problem', 'It answered with an error; it is probably restarting after an update.'],
  mesh: ['The Taskdesk network is not running', 'The app’s network helper did not start. Quit and open Taskdesk again.'],
  // The server is on the Taskdesk network (no Tailscale, no VPN): the helper runs, but finds no way to the server.
  meshroute: ['The server does not answer over the Taskdesk network', 'The app’s network helper runs, but finds no way to the server. The server may be down, or its port 443 blocked from outside.'],
  unknown: ['Can’t reach the Taskdesk server', 'Your internet works, but the server does not answer.'],
};

/** The texts for a verdict, with the server's reason when only the server fails, in the person's language. Pure. */
function textOf(verdict, server) {
  if (verdict !== 'server') return { title: L(TITLES[verdict]), hint: L(HINTS[verdict]) };
  const [title, hint] = SERVER[server?.reason] || SERVER.unknown;
  const status = server?.reason === 'http' && server.status ? ` (HTTP ${server.status})` : '';
  return { title: L(title) + status, hint: L(hint) };
}

/** What the person reads: title, hint and one row per check. `results.server`: true, false or probeServer's answer. Pure. */
function reportOf(results, at = Date.now()) {
  const srv = results.server && typeof results.server === 'object' ? results.server : null;
  const flat = { ...results, server: srv ? srv.ok : results.server };
  const verdict = verdictOf(flat);
  const mark = (v) => (v === true ? 'ok' : v === false || v === 'portal' ? 'fail' : 'skip');
  return {
    verdict,
    reason: verdict === 'server' ? srv?.reason || 'unknown' : null,
    ...textOf(verdict, srv),
    at,
    checks: [
      { id: 'network', label: L('Network'), state: mark(flat.network) },
      { id: 'dns', label: 'DNS', state: mark(flat.dns) },
      { id: 'internet', label: 'Internet', state: mark(flat.internet) },
      { id: 'ping', label: 'Ping', state: mark(flat.ping) },
      ...(srv && srv.tailscale != null ? [{ id: 'tailscale', label: 'Tailscale', state: mark(srv.tailscale) }] : []),
      { id: 'server', label: 'Server', state: mark(flat.server) },
    ],
  };
}

/** A tailnet address: a *.ts.net name or 100.64.0.0/10. Pure. */
function onTailnet(host) {
  if (/\.ts\.net$/i.test(host)) return true;
  const m = /^100\.(\d+)\./.exec(host);
  return !!m && +m[1] >= 64 && +m[1] <= 127;
}

/** Whether this computer has a Tailscale address (an interface in 100.64.0.0/10). Pure given the interfaces. */
function hasTailnetAddress(ifaces = require('node:os').networkInterfaces()) {
  return Object.values(ifaces).some((list) => (list || []).some((a) => a.family === 'IPv4' && onTailnet(a.address)));
}

/** Sort a failed request into a reason by its error code (undici puts it on `cause`). Pure. */
function reasonOfError(err) {
  const code = String(err?.cause?.code || err?.code || '');
  const name = String(err?.name || err?.cause?.name || '');
  if (/ENOTFOUND|EAI_AGAIN|EAI_NONAME|EAI_FAIL/.test(code)) return 'name';
  if (/ECONNREFUSED/.test(code)) return 'refused';
  if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/.test(code)) return 'tls';
  if (/TimeoutError|AbortError/.test(name) || /TIMEOUT|EHOSTUNREACH|ENETUNREACH|EHOSTDOWN|ECONNRESET/.test(code)) return 'timeout';
  return 'unknown';
}

/**
 * Ask the server, and when it fails say exactly why. `mesh`: the server is on the Taskdesk network (the app's own
 * helper; Tailscale does not matter then). Answers {ok, reason?, status?, tailscale?}.
 */
async function probeServer({ url, headers = {}, mesh = false, ensureMesh = async () => {}, fetchFn = fetch, ifaces } = {}) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {}
  const tailnet = !mesh && onTailnet(host);
  const tailscale = tailnet ? hasTailnetAddress(ifaces) : null;
  if (mesh) {
    try {
      await ensureMesh();
    } catch {
      return { ok: false, reason: 'mesh' };
    }
  }
  try {
    const res = await fetchFn(`${url}/`, { headers, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    // The helper's proxy answers 502 with X-Taskdesk-Net-Error when it found no way to the server (docs/mesh.md).
    if (mesh && res.status === 502 && res.headers?.get?.('x-taskdesk-net-error')) return { ok: false, reason: 'meshroute', tailscale };
    if (res.status >= 500) return { ok: false, reason: 'http', status: res.status, tailscale };
    return { ok: true, tailscale };
  } catch (err) {
    let reason = reasonOfError(err);
    // On a tailnet, a name that does not resolve or a dead route both mean Tailscale is off when this computer has
    // no tailnet address at all.
    if (tailscale === false && ['name', 'timeout', 'unknown'].includes(reason)) reason = 'tailscale';
    // On the Taskdesk network Tailscale and VPNs do not matter: no answer means the helper found no way to the server.
    if (mesh && ['name', 'timeout', 'unknown'].includes(reason)) reason = 'meshroute';
    return { ok: false, reason, tailscale };
  }
}

function timeout(promise, ms, value) {
  let t;
  return Promise.race([promise, new Promise((r) => (t = setTimeout(() => r(value), ms)))]).finally(() => clearTimeout(t));
}

/**
 * How the DNS check asks (#1307). On macOS a query straight to the DNS server is local network traffic whenever that
 * server sits on the local network (the router, a link-local IPv6 address, which is the rule at home): macOS then shows
 * its "find devices on local networks" alert for Taskdesk, right when the server does not answer (after a join, while
 * the Taskdesk network still comes up). Only the system resolver (getaddrinfo → mDNSResponder) is exempt, so there the
 * check asks it ('system'): a cached answer can pass while offline, but the 204 check and ping still tell offline
 * apart, and it is the same path every other request of the app takes. Elsewhere nothing asks, so the check keeps
 * asking the servers themselves ('direct'). Pure.
 */
function dnsMode(platform = process.platform) {
  return platform === 'darwin' ? 'system' : 'direct';
}

async function checkDns(dns = require('node:dns'), platform = process.platform) {
  try {
    if (dnsMode(platform) === 'system') {
      const a = await timeout(dns.promises.lookup(CHECK_HOST, { family: 4, all: true }), TIMEOUT_MS, null);
      return Array.isArray(a) && a.length > 0;
    }
    const resolver = new dns.promises.Resolver({ timeout: TIMEOUT_MS - 500, tries: 1 });
    const a = await timeout(resolver.resolve4(CHECK_HOST), TIMEOUT_MS, null);
    return Array.isArray(a) && a.length > 0;
  } catch {
    return false;
  }
}

/** true: the 204 came; 'portal': something else answered (a sign-in page); false: nothing. */
async function checkInternet(fetchFn = fetch) {
  try {
    const res = await fetchFn(CHECK_URL, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.status === 204 ? true : 'portal';
  } catch {
    return false;
  }
}

/** The ping command for this platform (macOS -t and Linux -W are seconds, Windows -w milliseconds). Pure. */
function pingArgs(platform = process.platform) {
  if (platform === 'win32') return ['ping', ['-n', '1', '-w', '2000', PING_IP]];
  if (platform === 'darwin') return ['/sbin/ping', ['-c', '1', '-t', '2', PING_IP]];
  return ['ping', ['-c', '1', '-W', '2', PING_IP]];
}

function checkPing(execFile = require('node:child_process').execFile, platform = process.platform) {
  const [cmd, args] = pingArgs(platform);
  return timeout(
    new Promise((resolve) => {
      try {
        execFile(cmd, args, { timeout: TIMEOUT_MS, windowsHide: true }, (err) => resolve(!err));
      } catch {
        resolve(null);
      }
    }),
    TIMEOUT_MS + 500,
    false,
  );
}

/** Run every check at once (about 3 s at most). `server`: a function that resolves true when the server answers. */
async function runChecks({ online, server, dnsCheck = checkDns, internetCheck = checkInternet, pingCheck = checkPing } = {}) {
  const network = typeof online === 'function' ? online() : online;
  if (network === false) return reportOf({ network: false, dns: null, internet: null, ping: null, server: false });
  const [dns, internet, ping, srv] = await Promise.all([
    dnsCheck(),
    internetCheck(),
    pingCheck(),
    server ? timeout(Promise.resolve().then(server).catch(() => false), TIMEOUT_MS + 500, { ok: false, reason: 'timeout' }) : null,
  ]);
  return reportOf({ network: true, dns, internet, ping, server: srv });
}

module.exports = { CHECK_URL, PING_IP, verdictOf, reportOf, textOf, onTailnet, hasTailnetAddress, reasonOfError, probeServer, pingArgs, dnsMode, checkDns, checkInternet, checkPing, runChecks };
