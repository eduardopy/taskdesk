// Logins (multiplayer): the state of a person's connector logins and stored keys, from their own taskdesk on the
// server, so they can see what broke and log the server in again from any device (web or iPhone).
//
// - The page: every connector with its state (a login connector: ok, error, expired, needs a login; the kit keeps
//   the last renewal error, e.g. invalid_grant) and every stored key by service and name, when it was stored and its
//   last check. Never a value or token: the kit only prints names and states.
// - Actions: "Sign in again" (the kit's authorize link; the provider comes back to /oauth/cb/…, routes/connectors.ts),
//   "Replace" a key (value on stdin), "Check" a connector (an initialize through the person's gateway) or a key (the
//   kit's one cheap request).
// - Monitor: every LOGINS_CHECK_MS each person's state is read; something newly broken becomes a notice in the app
//   (a live message to that person only) and a push to their phones. The last state is kept for the badge.
import type { KitPerson, GatewayStatus, LoginState, SecretItem } from './kit.ts';
import { KIT_SERVICE, gatewayStatus, secretItems } from './kit.ts';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, broadcast } from './store.ts';
import { isMultiplayer, listPeople } from './people.ts';
import { publicHosts } from './mode.ts';
import { accountsOf, type Account } from './vault.ts';

export type ConnectorRow = {
  name: string;
  kind: string;
  /** ok for keys and local connectors; for logins what the kit says. */
  state: LoginState;
  error?: string;
  errorAt?: string;
  expiresAt?: string;
  refreshedAt?: string;
  /** A browser login can renew it ("Sign in again"). */
  canLogin: boolean;
  /**
   * How it signs in, the page's groups: `login` a browser login the server renews itself, `key` a stored key
   * (Replace), `account` a Google/Microsoft account whose sign-in the connector keeps on the server, `protected`
   * an account whose sign-in lives on the iPhone (Face ID per task), `server` nothing to sign in.
   */
  group: ConnectorGroup;
  /** The stored keys it uses, as secret ids (`service/name`), so the page can offer "Replace" right on it. */
  keys?: string[];
  /** The account it signs in to. */
  email?: string;
  /** Its sign-in lives on the person's phone: the provider (google, microsoft). */
  provider?: string;
  /** A Google account signed in for at most this many days (then expiresAt is when it ends or ended). */
  maxAgeDays?: number;
  /** Its level, as for passwords and secrets: Fills at once, Asks you, Never for agents (levelOf). */
  level: ConnectorLevel;
  /** The levels it can be set to today (levelOf). */
  levels: ConnectorLevel[];
};
export type ConnectorGroup = 'login' | 'key' | 'account' | 'protected' | 'server';
export type ConnectorLevel = 'free' | 'approval' | 'never';

/**
 * A connector's level and the levels it can have today (docs/connectors.md "Levels"). "Asks you" is enforced where the
 * sign-in lives on the person's phone (the code name `protected`: each task asks there, vaultmcp.ts); such a connector
 * cannot fill at once, since nothing on the server can sign it in. Every other connector fills at once or is off for
 * agents ("Never for agents", the kit's `level: never`); "Asks you" for them needs an approval step of their own (later).
 */
export function levelOf(c: { protected?: string; level?: string }): { level: ConnectorLevel; levels: ConnectorLevel[] } {
  const off = c.level === 'never';
  if (c.protected) return { level: off ? 'never' : 'approval', levels: ['approval', 'never'] };
  return { level: off ? 'never' : 'free', levels: ['free', 'never'] };
}
export type SecretRow = SecretItem;
export type Broken = { kind: 'connector' | 'secret'; id: string; name: string; reason: string };
export type Logins = { connectors: ConnectorRow[]; secrets: SecretRow[]; broken: Broken[]; at: string };

export function groupOf(c: { kind: string; keys?: string[]; email?: string; protected?: string }): ConnectorGroup {
  if (c.protected) return 'protected';
  if (c.kind === 'login') return 'login';
  if (c.email) return 'account';
  if (c.kind === 'key' || c.keys?.length) return 'key';
  return 'server';
}

/** The page's rows from the kit's status and keys (pure, tested). */
export function summarize(status: GatewayStatus, secrets: SecretItem[], now = new Date()): Logins {
  const connectors: ConnectorRow[] = status.connectors
    .map((c) => {
      const login = c.kind === 'login';
      // A Google account whose sign-in the kit keeps here (kit/lib/signin.mjs): not signed in (never, or past its
      // maximum age, when the kit deleted the token) is broken too, and Taskdesk signs it in again (googlesignin.ts).
      const account = c.loginable === true && !c.protected;
      const state: LoginState = login ? (c.state ?? (c.signedIn ? 'ok' : 'needs-login')) : account && c.signedIn === false ? 'needs-login' : 'ok';
      return {
        name: c.name,
        kind: c.kind,
        state,
        ...(c.error ? { error: c.error } : {}),
        ...(c.errorAt ? { errorAt: c.errorAt } : {}),
        ...(c.expiresAt ? { expiresAt: c.expiresAt } : {}),
        ...(c.refreshedAt ? { refreshedAt: c.refreshedAt } : {}),
        ...(account && c.maxAgeDays ? { maxAgeDays: c.maxAgeDays } : {}),
        // An open server (no sign-in needed) can still be signed in, e.g. for a higher rate limit: optional, never broken.
        canLogin: login || account || c.kind === 'open',
        group: groupOf(c),
        ...(c.keys?.length ? { keys: c.keys.map((k) => `${KIT_SERVICE}/${k}`) } : {}),
        ...(c.email ? { email: c.email } : {}),
        ...(c.protected && c.protected !== 'yes' ? { provider: c.protected } : {}),
        ...levelOf(c),
      };
    })
    .sort((a, b) => Number(a.state === 'ok') - Number(b.state === 'ok') || a.name.localeCompare(b.name));
  // A key connector whose key is not stored at all cannot start: that is broken too (Replace stores it).
  const stored = new Set(secrets.map((s) => `${s.service}/${s.name}`));
  // A connector off for agents (Never for agents) needs nobody: no notice, no push for it.
  const used = connectors.filter((c) => c.level !== 'never');
  const missing = used.filter((c) => c.group === 'key' && c.keys?.some((k) => !stored.has(k)));
  const broken: Broken[] = [
    ...missing.map((c) => ({ kind: 'connector' as const, id: `connector:${c.name}`, name: c.name, reason: `Key missing: ${c.keys!.filter((k) => !stored.has(k)).map((k) => k.replace(/^taskdesk\//, '')).join(', ')}` })),
    ...used.filter((c) => c.state !== 'ok').map((c) => ({ kind: 'connector' as const, id: `connector:${c.name}`, name: c.name, reason: reasonOf(c, now.getTime()) })),
    ...secrets.filter((s) => s.check?.ok === false).map((s) => ({ kind: 'secret' as const, id: `secret:${s.service}/${s.name}`, name: secretLabel(s), reason: s.check?.detail || 'The last check failed' })),
  ];
  return { connectors, secrets, broken, at: now.toISOString() };
}

export const secretLabel = (s: Pick<SecretItem, 'service' | 'name'>) => (s.service === 'taskdesk' ? s.name : `${s.service}/${s.name}`);

export function reasonOf(c: Pick<ConnectorRow, 'state' | 'error' | 'expiresAt' | 'maxAgeDays'>, now = Date.now()): string {
  if (c.state === 'needs-login' && c.maxAgeDays && c.expiresAt && Date.parse(c.expiresAt) <= now) return `Sign-in ended (${c.maxAgeDays} days)`;
  if (c.state === 'error') return c.error ? `Sign-in broken: ${c.error.replace(/^[^:]*: /, '')}` : 'Sign-in broken';
  if (c.state === 'expired') return 'Sign-in expired';
  if (c.state === 'needs-login') return 'Not signed in';
  return 'OK';
}

/** What is broken now and was not before (by id): these become a notice. */
export function newlyBroken(before: Broken[] | undefined, now: Broken[]): Broken[] {
  if (!before) return now;
  const had = new Set(before.map((b) => b.id));
  return now.filter((b) => !had.has(b.id));
}

/** The notice for the person: one short line. */
export function noticeText(list: Broken[]): string {
  if (!list.length) return '';
  const first = `${list[0].name}: ${list[0].reason}`;
  return list.length === 1 ? first : `${first} (and ${list.length - 1} more)`;
}

/** The WhatsApp line: what broke and where to fix it (the app's public address when the server has one). A tailnet or
 *  Taskdesk network name is no address for a messenger: a phone with only the Taskdesk network cannot open it. */
export function chatText(list: Broken[], host?: string): string {
  if (host && /(^|\.)(ts\.net|internal|invalid|localhost)$/i.test(host)) host = undefined;
  const where = host ? `https://${host}/` : 'Connectors';
  return `🔑 ${noticeText(list)}. Sign in again in Taskdesk › Connectors${host ? `: ${where}` : '.'}`;
}

// ---- State per person ----

const TOLD = () => path.join(DATA_DIR, 'logins-told.json');
function loadTold(): Record<string, string[]> {
  try {
    const j = JSON.parse(fs.readFileSync(TOLD(), 'utf8'));
    return j && typeof j === 'object' ? j : {};
  } catch {
    return {};
  }
}
function saveTold(v: Record<string, string[]>) {
  try {
    fs.writeFileSync(TOLD(), `${JSON.stringify(v)}\n`, { mode: 0o600 });
  } catch {
    // not kept: told again next time
  }
}

const last = new Map<string, Logins>();
/** The last state read for a person (the badge), or undefined before the first read. */
export const lastLogins = (person: string) => last.get(person);

type Reader = (p: KitPerson) => Promise<Logins>;
const readKit: Reader = async (p) => {
  const [status, secrets] = await Promise.all([gatewayStatus(p), secretItems(p).catch(() => [] as SecretItem[])]);
  return summarize(withVaultLevels(status, accountsOf(p.id)), secrets);
};

/** A connector whose sign-in is on the phone keeps its level with its account (vault.ts `off`), not in the kit. */
export function withVaultLevels(status: GatewayStatus, accounts: Pick<Account, 'connector' | 'off'>[]): GatewayStatus {
  const off = new Set(accounts.filter((a) => a.off && a.connector).map((a) => a.connector));
  return {
    ...status,
    connectors: status.connectors.map((c) => {
      if (!c.protected) return c;
      const { level: _kit, ...rest } = c;
      return off.has(c.name) ? { ...rest, level: 'never' as const } : rest;
    }),
  };
}
let reader: Reader = readKit;
type Notifier = (person: string, title: string, body: string) => Promise<unknown>;
let pushNotify: Notifier | null = null;
/** One line to the person's WhatsApp chat (whatsapp.ts notifyWhatsApp; nothing when it is not live). */
type ChatNotifier = (person: string, text: string) => Promise<unknown>;
let chatNotify: ChatNotifier | null = null;
/** Read the state, send pushes and WhatsApp lines (index.ts; tests use fakes). */
export function setLoginsIo(io: { read?: Reader; push?: Notifier | null; chat?: ChatNotifier | null }) {
  if (io.read) reader = io.read;
  if (io.push !== undefined) pushNotify = io.push;
  if (io.chat !== undefined) chatNotify = io.chat;
}
export function resetLogins() {
  last.clear();
  reader = readKit;
  pushNotify = null;
  chatNotify = null;
  appLogins.clear();
}

/**
 * Reads the person's state, remembers it and tells them what newly broke: a live message (their app windows only)
 * and, from the monitor, a push. `notify: false` for a read the person asked for (the page shows it anyway).
 */
export async function refreshLogins(p: KitPerson, { notify = true }: { notify?: boolean } = {}): Promise<Logins> {
  const now = await reader(p);
  last.set(p.id, now);
  // What was told survives a restart (told.json): a login that stays broken is told once, not after every restart.
  const told = loadTold();
  const fresh = newlyBroken(told[p.id]?.map((id) => ({ id }) as Broken), now.broken);
  if (notify || fresh.length === 0) saveTold({ ...told, [p.id]: now.broken.map((b) => b.id) });
  broadcast({ type: 'logins', person: p.id, broken: now.broken.length, ...(notify && fresh.length ? { notice: noticeText(fresh) } : {}) });
  if (notify && fresh.length && pushNotify) await pushNotify(p.id, 'A login needs you', `${noticeText(fresh)}. Open Connectors to fix it.`).catch(() => {});
  if (notify && fresh.length && chatNotify) await chatNotify(p.id, chatText(fresh, publicHosts()[0])).catch(() => {});
  return now;
}

/** Monitor: every person's state now and then (multiplayer only). */
export const LOGINS_CHECK_MS = Number(process.env.TASKDESK_LOGINS_CHECK_MS ?? 10 * 60_000);
let started = false;
export function startLogins(people: () => KitPerson[] = () => listPeople()) {
  if (started || !isMultiplayer() || process.env.TASKDESK_LOGINS === '0') return;
  started = true;
  const tick = async () => {
    for (const p of people()) await refreshLogins(p).catch(() => {});
  };
  setTimeout(() => void tick(), 60_000).unref();
  setInterval(() => void tick(), LOGINS_CHECK_MS).unref();
}

// ---- A login started from the iPhone app: the callback sends the browser back into the app ----

/** The app's own address an in-app sign-in (ASWebAuthenticationSession) ends on. */
export const APP_RETURN = 'taskdesk://logins';
const APP_MS = 15 * 60_000;
const appLogins = new Map<string, number>();
const appKey = (person: string, connector: string) => `${person}/${connector}`;
export function markAppLogin(person: string, connector: string, now = Date.now()) {
  appLogins.set(appKey(person, connector), now + APP_MS);
}
/** Whether this sign-in came from the app (used once). */
export function takeAppLogin(person: string, connector: string, now = Date.now()): boolean {
  const k = appKey(person, connector);
  const until = appLogins.get(k);
  appLogins.delete(k);
  return until !== undefined && until > now;
}
