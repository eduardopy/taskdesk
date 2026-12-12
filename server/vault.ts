// Protected connectors: the same connectors as every other one (kit/lib/protected.mjs), but their sign-in (refresh
// token) lives only in the person's iPhone Keychain, behind Face ID (ios/Taskdesk/VaultView.swift). Nothing on the
// server can make an access token for them.
//
// A task's session gets a protected connector through Taskdesk's own endpoint (/vaultmcp/<task>/<connector>,
// vaultmcp.ts). Its tools list freely; the first tool call (or `protected_access`, to ask ahead with a reason) asks
// the person: a push, and the approval sheet as soon as the app opens. Approve on the phone (Face ID) mints a
// short-lived access token at the provider, read only or read and write, and posts it to the phone listener. The
// token stays in this process's memory (never on disk, in an API response, a task event or the agent's context) and
// goes to the person's gateway with each call of that task; it ends after the approved minutes, on End now on the
// phone, or on a restart. Every call is logged for the phone. A request (no token yet) stays open until the person
// approves or denies it, also across a restart, or until its task is archived, deleted or handed over.
//
// Approve, deny and end exist only on the phone listener (mobile.ts, `vaultRoute`), not in the app's API router, so
// neither the web app nor an agent's `api` tool can reach them. Without the phone's refresh token an approval is
// worth nothing anyway.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DATA_DIR } from './store.ts';
import { readableConnectorError } from './vaulterrors.ts';
import { googleClient } from '../kit/lib/googleclient.mjs';
import { microsoftClient } from '../kit/lib/msclient.mjs';

export type ProviderId = 'microsoft' | 'google';
export type Mode = 'read' | 'write';

/** The scopes a protected account signs in with on the phone, and asks for again on each approval. */
export const SCOPES: Record<ProviderId, Record<Mode, string[]>> = {
  google: {
    read: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/documents.readonly',
      'https://www.googleapis.com/auth/spreadsheets.readonly',
      'https://www.googleapis.com/auth/presentations.readonly',
      'https://www.googleapis.com/auth/contacts.readonly',
      'https://www.googleapis.com/auth/tasks.readonly',
    ],
    write: [
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/gmail.compose',
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/calendar',
      'https://www.googleapis.com/auth/documents',
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/presentations',
      'https://www.googleapis.com/auth/contacts',
      'https://www.googleapis.com/auth/tasks',
      // Apps Script (read, change and run a project through the API) and Gmail settings (workspace-mcp: filters).
      // Only with writing: the phone apps check a read-only token against their own read list, so new read scopes
      // there would need an app update first.
      'https://www.googleapis.com/auth/script.projects',
      'https://www.googleapis.com/auth/script.deployments',
      'https://www.googleapis.com/auth/script.processes',
      'https://www.googleapis.com/auth/script.metrics',
      'https://www.googleapis.com/auth/script.external_request',
      'https://www.googleapis.com/auth/script.scriptapp',
      'https://www.googleapis.com/auth/gmail.settings.basic',
    ],
  },
  microsoft: {
    read: ['Mail.Read', 'Files.Read', 'Calendars.Read', 'Contacts.Read', 'Tasks.Read', 'Notes.Read', 'User.Read'].map((s) => `https://graph.microsoft.com/${s}`),
    write: ['Mail.ReadWrite', 'Mail.Send', 'Files.ReadWrite', 'Calendars.ReadWrite', 'Contacts.ReadWrite', 'Tasks.ReadWrite', 'Notes.ReadWrite', 'User.Read'].map((s) => `https://graph.microsoft.com/${s}`),
  },
};
const IDENTITY: Record<ProviderId, string> = { google: 'openid email', microsoft: 'openid email offline_access' };

/** What the phone needs to sign in and to mint an access token (public clients with PKCE: no secret anywhere). */
export type ProviderConfig = {
  id: ProviderId;
  name: string;
  clientId: string;
  authorizeUrl: string;
  tokenUrl: string;
  redirectUri: string;
  /** Sign-in scopes: read only, and with writing allowed. */
  signIn: Record<Mode, string>;
  /** Scopes of an approval's access token, per mode (the phone narrows the token where the provider can). */
  access: Record<Mode, string>;
  /** Old apps (before connectors): mail only. */
  signInScope: string;
  accessScope: { read: string };
  authorizeExtra: Record<string, string>;
};

/** Saved OAuth client IDs configured by an admin from the app (vault.json), used when no env var overrides them. */
export type VaultClientSource = 'env' | 'saved' | 'cloud' | 'off' | null;
export type VaultClientInfo = {
  configured: boolean;
  source: VaultClientSource;
  clientId?: string;
  bundleId: string;
};
export type VaultClientsState = Record<ProviderId, VaultClientInfo>;

const GOOGLE_CLIENT_ID = /^[a-z0-9][a-z0-9._-]{4,180}\.apps\.googleusercontent\.com$/i;
const MICROSOFT_CLIENT_ID = /^[0-9a-f-]{8,64}$/i;

function savedClient(provider: ProviderId): string {
  return load().clients?.[provider]?.trim() || '';
}

/** Status of the server's protected-account OAuth clients (for Connectors guided setup). */
export function vaultClientsState(env: NodeJS.ProcessEnv = process.env): VaultClientsState {
  const bundleId = env.TASKDESK_APNS_TOPIC?.trim() || 'dev.taskdesk.mobile';
  const info = (id: ProviderId, envVal: string | undefined, cloudVal: string | null | undefined): VaultClientInfo => {
    const raw = envVal?.trim() || '';
    if (raw.toLowerCase() === 'off') return { configured: false, source: 'off', bundleId };
    if (raw) return { configured: true, source: 'env', clientId: raw, bundleId };
    const own = savedClient(id);
    if (own) return { configured: true, source: 'saved', clientId: own, bundleId };
    const cloud = cloudVal?.trim() || '';
    if (cloud) return { configured: true, source: 'cloud', bundleId };
    return { configured: false, source: null, bundleId };
  };
  return {
    google: info('google', env.TASKDESK_VAULT_GOOGLE_CLIENT_ID, googleClient(env)?.phone),
    microsoft: info('microsoft', env.TASKDESK_VAULT_MICROSOFT_CLIENT_ID, microsoftClient(env)?.phone),
  };
}

/** Saves (or clears, when empty/null) an admin-configured OAuth client ID for protected accounts (no restart needed). */
export function setVaultClient(provider: unknown, clientId: unknown, env: NodeJS.ProcessEnv = process.env): VaultClientsState {
  if (provider !== 'google' && provider !== 'microsoft') throw new Error('Unknown provider.');
  const raw = clientId == null ? '' : String(clientId).trim();
  const s = load();
  if (!raw) {
    if (s.clients) {
      delete s.clients[provider];
      if (!Object.keys(s.clients).length) delete s.clients;
      save();
    }
    return vaultClientsState(env);
  }
  if (provider === 'google' && !GOOGLE_CLIENT_ID.test(raw)) {
    throw new Error('Enter a Google OAuth client ID (ends with .apps.googleusercontent.com), not a client secret.');
  }
  if (provider === 'microsoft' && !MICROSOFT_CLIENT_ID.test(raw)) {
    throw new Error('Enter a Microsoft application (client) ID.');
  }
  (s.clients ??= {})[provider] = raw;
  save();
  return vaultClientsState(env);
}

/** The providers this server is set up for (env var, admin-saved client in vault.json, or Taskdesk Cloud's file). */
/** `platform`: the phone that signs in. The Android app has its own redirects (docs/android.md, "Protected"):
 *  Microsoft msauth.<Android package>://auth, Google the reversed id of an iOS-type client (its own, else the iPhone's). */
export function providers(env: NodeJS.ProcessEnv = process.env, platform: 'ios' | 'android' = 'ios'): ProviderConfig[] {
  const android = platform === 'android';
  const list: ProviderConfig[] = [];
  const cfg = (id: ProviderId) => ({
    signIn: { read: `${IDENTITY[id]} ${SCOPES[id].read.join(' ')}`, write: `${IDENTITY[id]} ${[...new Set([...SCOPES[id].read, ...SCOPES[id].write])].join(' ')}` },
    access: { read: SCOPES[id].read.join(' '), write: [...new Set([...SCOPES[id].read, ...SCOPES[id].write])].join(' ') },
    signInScope: `${IDENTITY[id]} ${SCOPES[id].read[0]}`,
    accessScope: { read: SCOPES[id].read[0] },
  });
  // Without an app of its own a Taskdesk Cloud server uses the Cloud's (the operator's
  // /etc/taskdesk/oauth/microsoft.json `phone`, docs/cloud-clients.md; never in the repository); a self-hosted server
  // has none unless an admin sets one. `off` (or TASKDESK_MICROSOFT_CLIENT=off) turns Microsoft off here.
  const ownMs = env.TASKDESK_VAULT_MICROSOFT_CLIENT_ID?.trim();
  const ms = ownMs?.toLowerCase() === 'off' ? '' : ownMs || savedClient('microsoft') || microsoftClient(env)?.phone || '';
  if (ms)
    list.push({
      id: 'microsoft',
      name: 'Microsoft (Outlook, OneDrive, Calendar)',
      clientId: ms,
      // Personal accounts: the consumers authority (refresh tokens from "common" are refused for them).
      authorizeUrl: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize',
      tokenUrl: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
      // The app's MSAL redirect: msauth.<bundle id>://auth (the bundle id is the push topic).
      redirectUri: android
        ? env.TASKDESK_VAULT_MICROSOFT_ANDROID_REDIRECT?.trim() || `msauth.${env.TASKDESK_ANDROID_PACKAGE?.trim() || 'dev.taskdesk.mobile'}://auth`
        : env.TASKDESK_VAULT_MICROSOFT_REDIRECT?.trim() || `msauth.${env.TASKDESK_APNS_TOPIC?.trim() || 'dev.taskdesk.mobile'}://auth`,
      ...cfg('microsoft'),
      authorizeExtra: { prompt: 'select_account' },
    });
  // Without a client of its own a Taskdesk Cloud server uses the Cloud's (the operator's
  // /etc/taskdesk/oauth/google.json `phone`, docs/cloud-clients.md; never in the repository, Google's terms);
  // a self-hosted server has none unless an admin sets one. `off` (or TASKDESK_GOOGLE_CLIENT=off) turns Google off here.
  const own = (android && env.TASKDESK_VAULT_GOOGLE_ANDROID_CLIENT_ID?.trim()) || env.TASKDESK_VAULT_GOOGLE_CLIENT_ID?.trim();
  const g = own?.toLowerCase() === 'off' ? '' : own || savedClient('google') || googleClient(env)?.phone || '';
  if (g) {
    // An iOS client: its redirect is the reversed client ID.
    const rev = g.replace(/\.apps\.googleusercontent\.com$/, '');
    list.push({
      id: 'google',
      name: 'Google (Gmail, Drive, Calendar, Docs)',
      clientId: g,
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      redirectUri: `com.googleusercontent.apps.${rev}:/oauthredirect`,
      ...cfg('google'),
      authorizeExtra: { access_type: 'offline', prompt: 'consent select_account' },
    });
  }
  return list;
}

/** A protected account = one protected connector of the person (its name in their kit). */
export type Account = {
  id: string;
  provider: ProviderId;
  email: string;
  addedAt: number;
  /** The kit connector (e.g. google-private); missing for accounts added before connectors. */
  connector?: string;
  /** Writing was allowed at the sign-in on the phone. */
  write?: boolean;
  /** Level "Never for agents" (Taskdesk › Connectors): no task gets the connector; else it is "Asks you". */
  off?: boolean;
};
export type Call = { at: number; tool: string; status: 'ok' | 'error' | 'refused'; detail?: string };
export type Grant = {
  id: string;
  /** The person whose account it is ('' single-user). */
  person: string;
  taskId: string;
  taskTitle: string;
  account: string;
  mode: Mode;
  reason: string;
  minutes: number;
  createdAt: number;
  state: 'pending' | 'active' | 'denied' | 'ended' | 'expired';
  decidedAt?: number;
  /** End of the access (the shorter of the requested minutes and the token's lifetime). */
  until?: number;
  /** task: the task was archived, deleted or handed to another person; replaced: too many open requests of the task. */
  endedBy?: 'phone' | 'time' | 'restart' | 'error' | 'team' | 'task' | 'replaced' | 'off';
  /** The phone could not make the access after Face ID (the provider refused the sign-in, no network): ended, not
   *  denied; the agent may ask again. */
  error?: string;
  /** The failed request this one asks again for (the person's "Try again" on the phone). */
  retryOf?: string;
  calls: Call[];
};

const FILE = path.join(DATA_DIR, 'vault.json');
type Saved = { accounts: Record<string, Account[]>; grants: Grant[]; clients?: Partial<Record<ProviderId, string>> };
let saved: Saved | null = null;
/** The access of active grants: memory only. */
const tokens = new Map<string, { token: string; scope?: string }>();
const waiters = new Map<string, Set<() => void>>();
const listeners = new Set<(g: Grant) => void>();
const listener = (g: Grant) => {
  for (const fn of listeners) fn(g);
};

/** Called on every change of a grant (push, activity rows, the agent's message). */
export function onGrantChange(fn: (g: Grant) => void) {
  listeners.add(fn);
}

function load(): Saved {
  if (saved) return saved;
  try {
    const v = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Saved;
    const clients = v.clients && typeof v.clients === 'object' ? v.clients : undefined;
    saved = { accounts: v.accounts ?? {}, grants: Array.isArray(v.grants) ? v.grants : [], ...(clients ? { clients } : {}) };
  } catch {
    saved = { accounts: {}, grants: [] };
  }
  for (const g of saved.grants) {
    // Grants from before connectors: read only.
    if (!g.mode) g.mode = 'read';
    if (!Array.isArray(g.calls)) g.calls = [];
    // Calls from before connectors: a path and an HTTP status number; the phone reads tool + 'ok' | 'error'.
    g.calls = g.calls.map((c) => {
      const old = c as unknown as { path?: string; status?: unknown };
      const status = typeof old.status === 'number' ? (old.status >= 200 && old.status < 300 ? 'ok' : 'error') : (c.status ?? 'ok');
      return { at: c.at, tool: c.tool ?? old.path ?? '?', status, ...(c.detail ? { detail: c.detail } : {}) } as Call;
    });
    // A restart forgets every token: what was approved is over. An open request holds none: it stays for the person.
    if (g.state === 'active') Object.assign(g, { state: 'ended', endedBy: 'restart' });
  }
  return saved;
}

function save() {
  const s = load();
  // The last 200, and every open request (they wait for the person, however old).
  if (s.grants.length > 200) {
    const old = s.grants.slice(0, -200).filter((g) => g.state === 'pending');
    s.grants = [...old, ...s.grants.slice(-200)];
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(s, null, 1), { mode: 0o600 });
  fs.renameSync(FILE + '.tmp', FILE);
}

const id = (p: string) => `${p}_${randomBytes(6).toString('hex')}`;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/;
const CONNECTOR = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function accountsOf(person: string): Account[] {
  return load().accounts[person] ?? [];
}

/** The connector name for a new protected account: provider + a short word from the address (google-private …). */
export function connectorName(provider: ProviderId, email: string, label?: unknown, taken: string[] = []): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
  const fromLabel = typeof label === 'string' ? clean(label) : '';
  const [local, domain = ''] = email.split('@');
  const common = /^(gmail|googlemail|outlook|hotmail|live|msn|web|gmx|icloud|me|yahoo)\./.test(domain);
  const word = fromLabel || clean(common ? local : (domain.split('.')[0] ?? '')) || 'private';
  let name = `${provider}-${word}`.slice(0, 40).replace(/-$/, '');
  for (let n = 2; taken.includes(name); n++) name = `${provider}-${word}-${n}`.slice(0, 40);
  return name;
}

/** Adds an account after the sign-in on the phone (provider, address, whether writing was allowed). The caller
 *  makes its connector in the person's kit with `connector`. `taken`: connector names the person has already. */
export function addAccount(person: string, provider: unknown, email: unknown, opts: { write?: unknown; label?: unknown; taken?: string[] } = {}): Account {
  if (provider !== 'microsoft' && provider !== 'google') throw new Error('Unknown provider.');
  const mail = String(email ?? '').trim().toLowerCase();
  if (!EMAIL.test(mail)) throw new Error('No valid email address.');
  const s = load();
  const list = (s.accounts[person] ??= []);
  const write = opts.write === true;
  const taken = [...(opts.taken ?? []), ...list.map((a) => a.connector ?? '')];
  const have = list.find((a) => a.email === mail && a.provider === provider);
  if (have) {
    // Signed in again: writing as chosen now, and a connector when it had none.
    have.write = write;
    have.connector ??= connectorName(provider, mail, opts.label, taken);
    save();
    return have;
  }
  const a: Account = { id: id('acc'), provider, email: mail, addedAt: Date.now(), write, connector: connectorName(provider, mail, opts.label, taken) };
  list.push(a);
  save();
  return a;
}

export function removeAccount(person: string, accountId: unknown): Account | undefined {
  const s = load();
  const list = s.accounts[person] ?? [];
  const a = list.find((x) => x.id === accountId);
  if (!a) return undefined;
  s.accounts[person] = list.filter((x) => x !== a);
  for (const g of s.grants) if (g.person === person && g.account === a.id && (g.state === 'active' || g.state === 'pending')) finish(g, g.state === 'active' ? 'ended' : 'denied', 'phone');
  save();
  return a;
}

/**
 * A protected connector's level: "Asks you" (each task asks on the phone) or "Never for agents" (`off`: no task gets
 * it, and its open requests and accesses end now). "Fills at once" cannot be: its sign-in lives only on the phone.
 */
export function setAccountLevel(person: string, connector: string, level: 'approval' | 'never'): Account {
  const a = accountOfConnector(person, connector);
  if (!a) throw new Error('No such connector.');
  if (level !== 'approval' && level !== 'never') throw new Error('Its sign-in stays on your phone: "Asks you" or "Never for agents".');
  if (level === 'never') {
    a.off = true;
    for (const g of load().grants) if (g.person === person && g.account === a.id && (g.state === 'active' || g.state === 'pending')) finish(g, g.state === 'active' ? 'ended' : 'expired', 'off');
  } else delete a.off;
  save();
  return a;
}

/** The person's grants for the phone: the last 20, newest first; never a token. */
export function grantsOf(person: string): Grant[] {
  sweep();
  return load()
    .grants.filter((g) => g.person === person)
    .slice(-20)
    .reverse();
}

export function getGrant(grantId: string): Grant | undefined {
  return load().grants.find((g) => g.id === grantId);
}

/** Resolves an account by id, connector name or email for a person. */
export function findAccount(person: string, ref: string): Account | undefined {
  const r = ref.trim().toLowerCase();
  return accountsOf(person).find((a) => a.id === ref || a.email === r || a.connector === r);
}

export function accountOfConnector(person: string, connector: string): Account | undefined {
  return CONNECTOR.test(connector) ? accountsOf(person).find((a) => a.connector === connector) : undefined;
}

/** The task's active grant for this account that covers the mode (write covers read). */
export function activeGrant(taskId: string, accountId: string, mode: Mode): Grant | undefined {
  sweep();
  return load().grants.find((g) => g.taskId === taskId && g.account === accountId && g.state === 'active' && (mode === 'read' || g.mode === 'write') && tokens.has(g.id));
}

/** The task's open request for this account that covers the mode, if any. */
export function pendingGrant(taskId: string, accountId: string, mode: Mode): Grant | undefined {
  sweep();
  return load().grants.find((g) => g.taskId === taskId && g.account === accountId && g.state === 'pending' && (mode === 'read' || g.mode === 'write'));
}

export function request(input: { person: string; taskId: string; taskTitle: string; account: Account; mode?: Mode; reason: string; minutes?: number }): Grant {
  const reason = input.reason.trim().slice(0, 300);
  if (reason.length < 3) throw new Error('Say what you need the access for (reason).');
  const mode: Mode = input.mode === 'write' ? 'write' : 'read';
  if (mode === 'write' && !input.account.write) throw new Error(`${input.account.email} may only be read: writing was not allowed when it was added on the phone. The person can add it again on the phone with writing on.`);
  const minutes = Math.max(5, Math.min(60, Math.round(input.minutes ?? 30)));
  // Open requests never run out: at most MAX_OPEN_PER_TASK per task, a new one closes the oldest.
  const open = load().grants.filter((x) => x.taskId === input.taskId && x.state === 'pending');
  for (const x of open.slice(0, Math.max(0, open.length - MAX_OPEN_PER_TASK + 1))) finish(x, 'expired', 'replaced');
  const g: Grant = {
    id: id('grant'),
    person: input.person,
    taskId: input.taskId,
    taskTitle: input.taskTitle.slice(0, 90),
    account: input.account.id,
    mode,
    reason,
    minutes,
    createdAt: Date.now(),
    state: 'pending',
    calls: [],
  };
  load().grants.push(g);
  save();
  listener(g);
  return g;
}

/** At most this many open requests per task. */
export const MAX_OPEN_PER_TASK = 10;
/** The tasks with an open request or a live access (for the check at start, taskapprovals.ts). */
export const openGrantTaskIds = () => [...new Set(load().grants.filter((g) => g.state === 'pending' || g.state === 'active').map((g) => g.taskId))];

/** A failed approval may be tried again (the phone's "Try again") within this time. An open request never runs out. */
const RETRY_MS = 30 * 60_000;

function finish(g: Grant, state: Grant['state'], by?: Grant['endedBy']) {
  g.state = state;
  if (by) g.endedBy = by;
  if (!g.decidedAt) g.decidedAt = Date.now();
  tokens.delete(g.id);
  wake(g.id);
  listener(g);
}

/** Ends what ran out: active grants at their end (open requests wait for the person). */
export function sweep(now = Date.now()) {
  let changed = false;
  for (const g of load().grants) {
    if (g.state === 'active' && (g.until ?? 0) <= now) {
      finish(g, 'ended', 'time');
      changed = true;
    }
  }
  if (changed) save();
}

/** The phone approved (after Face ID) and sends the access token it minted. */
export function approve(person: string, grantId: string, accessToken: unknown, expiresIn: unknown, scope?: unknown): Grant {
  const g = getGrant(grantId);
  if (!g || g.person !== person) throw new Error('No such request.');
  if (g.state !== 'pending') throw new Error(`This request is ${g.state} already.`);
  if (typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 16_000) throw new Error('No access token.');
  const life = Math.max(60, Math.min(Number(expiresIn) || 3600, 24 * 3600)) * 1000;
  const now = Date.now();
  g.state = 'active';
  g.decidedAt = now;
  // A minute of margin before the provider's own end.
  g.until = now + Math.min(g.minutes * 60_000, life - 60_000);
  tokens.set(g.id, { token: accessToken, ...(typeof scope === 'string' && scope.length < 4000 ? { scope } : {}) });
  save();
  wake(g.id);
  listener(g);
  return g;
}

export function deny(person: string, grantId: string): Grant {
  const g = getGrant(grantId);
  if (!g || g.person !== person) throw new Error('No such request.');
  if (g.state === 'pending') {
    finish(g, 'denied', 'phone');
    save();
  }
  return g;
}

/** Ends a task's open requests and accesses whose account it may no longer use (a person left a Bot's team, the Bot
 *  ended): `keep` says which (person, account) pairs stay. */
export function endForTask(taskId: string, keep: (person: string, accountId: string) => boolean): number {
  let n = 0;
  for (const g of load().grants) {
    if (g.taskId !== taskId || (g.state !== 'active' && g.state !== 'pending') || keep(g.person, g.account)) continue;
    finish(g, g.state === 'active' ? 'ended' : 'expired', 'team');
    n++;
  }
  if (n) save();
  return n;
}

export function end(person: string, grantId: string): Grant {
  const g = getGrant(grantId);
  if (!g || g.person !== person) throw new Error('No such access.');
  if (g.state === 'active') {
    finish(g, 'ended', 'phone');
    save();
  } else if (g.state === 'pending') {
    finish(g, 'denied', 'phone');
    save();
  }
  return g;
}

/** The phone could not make the access after Face ID: the request ends with why, it is not denied. */
export function fail(person: string, grantId: string, error: unknown): Grant {
  const g = getGrant(grantId);
  if (!g || g.person !== person) throw new Error('No such request.');
  if (g.state === 'pending') {
    g.error = readableConnectorError(error).text.slice(0, 300);
    finish(g, 'ended', 'error');
    save();
  }
  return g;
}

/** The person's "Try again" after a failed approval: the same request once more, as a new one. */
export function retry(person: string, grantId: string, now = Date.now()): Grant {
  const g = getGrant(grantId);
  if (!g || g.person !== person) throw new Error('No such request.');
  if (g.state !== 'ended' || g.endedBy !== 'error' || now - (g.decidedAt ?? g.createdAt) > RETRY_MS) throw new Error('This request cannot be tried again: the agent asks again if it still needs it.');
  const open = load().grants.find((x) => x.retryOf === g.id && x.state === 'pending');
  if (open) return open;
  const account = accountsOf(person).find((a) => a.id === g.account);
  if (!account) throw new Error('This account is no longer set up.');
  const copy = request({ person, taskId: g.taskId, taskTitle: g.taskTitle, account, mode: g.mode, reason: g.reason, minutes: g.minutes });
  copy.retryOf = g.id;
  save();
  return copy;
}

function wake(grantId: string) {
  for (const fn of waiters.get(grantId) ?? []) fn();
  waiters.delete(grantId);
}

/** Waits until the request is decided or `ms` passed; returns the grant as it is then. */
export function waitFor(grantId: string, ms: number): Promise<Grant | undefined> {
  const g = getGrant(grantId);
  if (!g || g.state !== 'pending') return Promise.resolve(g);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      waiters.get(grantId)?.delete(done);
      resolve(getGrant(grantId));
    };
    const t = setTimeout(done, ms);
    t.unref?.();
    if (!waiters.has(grantId)) waiters.set(grantId, new Set());
    waiters.get(grantId)!.add(done);
  });
}

/** The access of an active grant, for the gateway call (never logged, never returned to anyone else). */
export function accessOf(grantId: string): { token: string; scope?: string; until: number } | null {
  const g = getGrant(grantId);
  const t = tokens.get(grantId);
  if (!g || g.state !== 'active' || !t) return null;
  return { ...t, until: g.until ?? Date.now() };
}

/** Logs one tool call of a grant for the phone. */
export function logCall(grantId: string, call: Omit<Call, 'at'>) {
  const g = getGrant(grantId);
  if (!g) return;
  g.calls.push({ at: Date.now(), ...call, ...(call.detail ? { detail: call.detail.slice(0, 200) } : {}) });
  if (g.calls.length > 500) g.calls.splice(0, g.calls.length - 500);
  save();
  listener(g);
}

/** The task is archived, deleted or handed over to another person: its open requests close, its accesses end. */
export function endTaskGrants(taskId: string): number {
  const open = load().grants.filter((g) => g.taskId === taskId && (g.state === 'active' || g.state === 'pending'));
  for (const g of open) finish(g, g.state === 'active' ? 'ended' : 'expired', 'task');
  if (open.length) save();
  return open.length;
}

/** The provider refused the token: the grant is over. */
export function revokeGrant(grantId: string) {
  const g = getGrant(grantId);
  if (g?.state === 'active') {
    finish(g, 'ended', 'time');
    save();
  }
}

/** For tests. */
export function _reset() {
  saved = { accounts: {}, grants: [] };
  tokens.clear();
  waiters.clear();
}
export const _file = FILE;
