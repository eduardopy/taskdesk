// Import from your computer (server/computerimport.ts is the design and the pure part). Server only.
//   GET  /api/import-computer         { available, computer: { id, name, platform, online } | null, scan, result }
//   POST /api/import-computer/scan    { mac?, passwords? }: reads what the paired computer has (names and counts) → { computer, at, parts };
//                                     `passwords: true` also looks for a password export in Downloads, Desktop and Documents
//                                     (on a Mac only then: macOS asks for each folder; the list says so before the click)
//   POST /api/import-computer/run     { parts, passwords?: { path, vault }, mac? }: imports the ticked parts → { results, summary }
//   POST /api/import-computer/open    opens the list (Settings › Import from your computer) in the person's open windows;
//                                     agents may call this one (the setup agent's `import` item), it imports nothing
// Who: the person's own click only. Agents (also the person's own, through `api`) get 403: the import reads keys on the
// computer and writes the person's rules and memory, so it is never an agent's step.
import type http from 'node:http';
import type { Router } from './router.ts';
import { json, readBody, route } from './router.ts';
import type { Ctx } from '../ctx.ts';
import { isServer } from '../mode.ts';
import { isMultiplayer } from '../people.ts';
import { actingPerson } from '../authz.ts';
import { broadcast } from '../store.ts';
import { computerPlatform, resolveMac, runOnMac, spawnOnMac, type MacPurpose } from '../macchannel.ts';
import { claudeBin } from '../runner.ts';
import { modelsReady } from '../modelready.ts';
import { githubLoginSettled } from '../github.ts';
import { memoryMode } from '../memory.ts';
import { overviewOf, importItems } from '../pwstore.ts';
import { parseImport } from '../pwimport.ts';
import { readMacFile } from './passwords.ts';
import { applyAction, loadStored, saveStored } from '../setupitems.ts';
import { IMPORTABLE, SCAN_PS, collectScript, isPartId, kitInput, looksForPasswords, parseCollect, parseScan, partsOf, scanSh, resultsOf, runKitAs, summaryOf, type FoundPart, type HereState, type PartId, type PartResult, type RawScan } from '../computerimport.ts';
import type { ComputerPlatform } from '../../web/device.ts';

/** The task id the computer's log and the Mac guard see for these reads (no task: the person's own click). */
const TASK = 'import-from-computer';
const BY = 'you (Import from your computer)';
const FRESH_MS = 30 * 60_000;

type Computer = { id: string; name: string; platform: ComputerPlatform; online: boolean };
type Scanned = { computer: Computer; at: number; raw: RawScan; parts: FoundPart[] };
const scans = new Map<string, Scanned>();
const results = new Map<string, { at: number; computer: string; results: PartResult[] }>();
const keyOf = (person: string | null) => person ?? '';

/** The person behind a request, or why not (agents never; several people: a person of this server). */
function whoOf(ctx: Ctx): { person: string | null } | { status: number; error: string } {
  if (ctx.actor.kind === 'agent' || ctx.via) return { status: 403, error: 'Import from your computer is your own click (Settings › Import from your computer); an agent cannot start it.' };
  if (!isMultiplayer()) return { person: null };
  const p = actingPerson(ctx);
  return p ? { person: p.id } : { status: 403, error: 'You are not a person of this server.' };
}

function computerOf(person: string | null, mac?: unknown): Computer | null {
  const m = resolveMac(person, typeof mac === 'string' && mac ? mac : null);
  if (!m.ok) return null;
  return { id: m.id, name: m.name, platform: computerPlatform(person, m.id) ?? 'mac', online: m.online };
}

/** A POSIX script on a Mac or Linux computer: `/bin/sh -s` with the script on stdin, so any login shell starts it. */
function shOnComputer(person: string | null, mac: string, script: string, label: string, timeoutMs: number, maxBytes = 64 << 20, purpose: MacPurpose = 'import-copy'): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    const p = spawnOnMac(person, { argv: [], script: '/bin/sh -s', cwd: '~', taskId: TASK, label, mac, purpose });
    const out: Buffer[] = [];
    let size = 0;
    let err = '';
    p.stdout.on('data', (d: Buffer) => {
      size += d.length;
      if (size <= maxBytes) out.push(d);
      else p.kill('SIGKILL');
    });
    p.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    p.on('error', () => {});
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.once('exit', (code: number | null) => {
      clearTimeout(timer);
      resolve({ code: size > maxBytes ? null : code, out: Buffer.concat(out).toString('utf8'), err: size > maxBytes ? 'too much output' : err });
    });
    p.stdin.end(script);
  });
}

const reason = (r: { err?: string; error?: string; code?: number | null; exitCode?: number | null }) => ((r.err ?? r.error ?? '').trim().split('\n').pop() || `exit ${r.code ?? r.exitCode}`).slice(0, 200);

async function hereState(ctx: Ctx, person: string | null, platform: ComputerPlatform): Promise<HereState> {
  const [model, github] = await Promise.all([modelsReady(ctx.person, claudeBin()).catch(() => ({ ready: false, which: [] })), githubLoginSettled(isMultiplayer() ? actingPerson(ctx) : undefined).catch(() => null)]);
  let vaults: HereState['vaults'] = null;
  try {
    vaults = overviewOf(person ?? '').map((v) => ({ slug: v.slug, name: v.name }));
  } catch {
    vaults = null;
  }
  return { platform, model, github, vaults, memory: memoryMode(person) !== 'off' };
}

async function scan(ctx: Ctx, person: string | null, mac?: unknown, passwords = false): Promise<Scanned> {
  const computer = computerOf(person, mac);
  if (!computer) throw new Error('No computer is paired yet. Open the desktop app on it (Mac, Windows or Linux), then trust it in Settings › Your computer (⇧D).');
  if (!computer.online) throw new Error(`${computer.name} is not connected: open the desktop app on it.`);
  // A Mac's Downloads, Desktop and Documents: only after the person's "Look for an export file" (or a look before).
  const before = scans.get(keyOf(person));
  const lookPw = looksForPasswords(computer.platform, passwords || (before?.computer.id === computer.id && before.raw.pwLooked));
  let out: string;
  if (computer.platform === 'windows') {
    const r = await runOnMac(person, TASK, { command: SCAN_PS, timeoutMs: 120_000, mac: computer.id, purpose: 'import-scan' }, BY);
    if (r.exitCode === null && !r.output) throw new Error(`Could not read ${computer.name}: ${reason(r)}`);
    out = r.output;
  } else {
    const r = await shOnComputer(person, computer.id, scanSh(lookPw), lookPw ? 'Import from your computer: what is there, and a password export in Downloads, Desktop, Documents (names only)' : 'Import from your computer: what is there (names only)', 180_000, 4 << 20, 'import-scan');
    if (r.code !== 0) throw new Error(`Could not read ${computer.name}: ${reason(r)}`);
    out = r.out;
  }
  const raw = parseScan(out);
  const s: Scanned = { computer, at: Date.now(), raw, parts: partsOf(raw, await hereState(ctx, person, computer.platform)) };
  scans.set(keyOf(person), s);
  return s;
}

const view = (s: Scanned) => ({ computer: s.computer, at: s.at, parts: s.parts });

async function run(ctx: Ctx, person: string | null, body: Record<string, unknown>) {
  const asked = Array.isArray(body.parts) ? body.parts.filter(isPartId).filter((p) => IMPORTABLE.includes(p)) : [];
  if (!asked.length) throw new Error('Tick at least one part to import.');
  const before = scans.get(keyOf(person));
  const want = typeof body.mac === 'string' && body.mac ? body.mac : before?.computer.id;
  const s = before && before.computer.id === want && Date.now() - before.at < FRESH_MS ? before : await scan(ctx, person, want);
  const live = computerOf(person, s.computer.id);
  if (!live?.online) throw new Error(`${s.computer.name} is not connected: open the desktop app on it.`);
  // Only what the scan offered (an import of a part it said it cannot do fails here, not halfway).
  const parts = asked.filter((p) => s.parts.find((x) => x.id === p)?.importable);
  const missing: Partial<Record<PartId, string>> = {};
  const skipped: Partial<Record<PartId, string>> = {};
  for (const p of asked) if (!parts.includes(p)) skipped[p] = s.parts.find((x) => x.id === p)?.why ?? s.parts.find((x) => x.id === p)?.detail ?? 'Nothing to import';
  const kitParts = typeof s.raw.kit === 'object' ? parts.filter((p) => p === 'connectors' || p === 'memory') : [];
  let bundle: Record<string, unknown> | null = null;
  let claudeMd: string | null = null;
  if (s.computer.platform === 'windows') {
    if (parts.includes('claudeMd')) {
      const r = await runOnMac(person, TASK, { command: '', action: { name: 'file.read', args: { path: '~/.claude/CLAUDE.md' } }, mac: s.computer.id, purpose: 'import-copy' }, BY);
      if (r.exitCode === 0) claudeMd = r.output;
      else missing.claudeMd = `Could not read it: ${reason(r)}`;
    }
  } else if (kitParts.length || parts.includes('claudeMd')) {
    const r = await shOnComputer(person, s.computer.id, collectScript(kitParts, parts.includes('claudeMd')), `Import from your computer: ${[...kitParts, ...(parts.includes('claudeMd') ? ['CLAUDE.md'] : [])].join(', ')}`, 300_000);
    if (r.code !== 0) for (const p of [...kitParts, 'claudeMd' as const]) missing[p] = `Could not read it: ${reason(r)}`;
    else ({ bundle, claudeMd } = parseCollect(r.out));
    if (r.code === 0 && kitParts.length && !bundle) for (const p of kitParts) missing[p] = 'Taskdesk’s command line on your computer gave no answer; update Taskdesk there and try again';
  }
  const input = kitInput({ from: s.computer.name, parts, bundle, claudeMd, raw: s.raw });
  bundle = null;
  claudeMd = null;
  let report: unknown = { parts: {} };
  if (Object.keys(input).length > 1) {
    try {
      report = await runKitAs(person, ['_import-from-computer'], JSON.stringify(input));
    } catch (e) {
      for (const p of parts) if (p !== 'passwords') missing[p] = (e as Error).message.slice(0, 300);
    }
  }
  const out = resultsOf(asked, report, missing, skipped);
  if (asked.includes('passwords')) out.push(skipped.passwords !== undefined ? { id: 'passwords', state: 'skipped', detail: skipped.passwords } : await importPasswords(person, s, body.passwords));
  const order = (r: PartResult) => IMPORTABLE.indexOf(r.id);
  out.sort((a, b) => order(a) - order(b));
  const summary = summaryOf(out);
  results.set(keyOf(person), { at: Date.now(), computer: s.computer.name, results: out });
  if (out.some((r) => r.state === 'done')) {
    saveStored(ctx.person, applyAction(loadStored(ctx.person), 'import', 'done', 'person', `From ${s.computer.name}: ${summary}`));
    broadcast({ type: 'setup-items', ...(ctx.person ? { person: ctx.person } : {}) });
  }
  return { results: out, summary, computer: s.computer };
}

/** The export file the scan found, into the vault the person picked (the import of Settings › Passwords). */
async function importPasswords(person: string | null, s: Scanned, pick: unknown): Promise<PartResult> {
  const fail = (detail: string): PartResult => ({ id: 'passwords', state: 'failed', detail });
  const p = (pick && typeof pick === 'object' ? pick : {}) as { path?: unknown; vault?: unknown };
  const file = s.raw.pwFiles.find((f) => f.path === p.path);
  if (!file) return fail('Pick one of the files the scan found.');
  const pw = person ?? '';
  const vault = overviewOf(pw).find((v) => v.slug === p.vault);
  if (!vault) return fail('Pick a vault.');
  try {
    const f = await readMacFile(person, TASK, file.path, s.computer.id, false);
    const r = parseImport(f.name.slice(0, 200), f.data, undefined);
    const done = importItems(pw, vault.slug, r.items, r.format, false);
    broadcast({ type: 'site-logins', ...(pw ? { person: pw } : {}) });
    return { id: 'passwords', state: done.added || done.updated ? 'done' : 'skipped', detail: `${file.name} into ${vault.name}: ${done.added} added, ${done.updated} updated${done.failed ? `, ${done.failed} failed` : ''}. Delete the file on your computer now.` };
  } catch (e) {
    return fail((e as Error).message.slice(0, 300));
  }
}

export function register(router: Router) {
  router.add(async (ctx: Ctx, req: http.IncomingMessage, res: http.ServerResponse, url: URL) => {
    const { parts, method } = route(req, url);
    if (parts[0] !== 'api' || parts[1] !== 'import-computer' || parts.length > 3) return false;
    if (!isServer()) return json(res, 404, { error: 'Import from your computer is for a Taskdesk server.' });
    if (parts.length === 3 && parts[2] === 'open' && method === 'POST') {
      broadcast({ type: 'import-computer-open', ...(ctx.person ? { person: ctx.person } : {}) });
      return json(res, 200, { ok: true, note: 'The open Taskdesk windows now show Settings › Import from your computer. The person scans, ticks and presses Import there; the import marks the setup item.' });
    }
    const w = whoOf(ctx);
    if ('error' in w) return json(res, w.status, { error: w.error });
    const person = w.person;
    try {
      if (parts.length === 2 && method === 'GET') {
        const s = scans.get(keyOf(person));
        const computer = computerOf(person, s?.computer.id) ?? computerOf(person);
        return json(res, 200, { available: true, computer, scan: s && computer && s.computer.id === computer.id ? view(s) : null, result: results.get(keyOf(person)) ?? null });
      }
      if (parts.length === 3 && parts[2] === 'scan' && method === 'POST') {
        const body = await readBody(req);
        return json(res, 200, view(await scan(ctx, person, body.mac, body.passwords === true)));
      }
      if (parts.length === 3 && parts[2] === 'run' && method === 'POST') {
        const body = await readBody(req);
        return json(res, 200, await run(ctx, person, body));
      }
    } catch (e) {
      return json(res, 400, { error: (e as Error).message });
    }
    return false;
  });
}

export const _test = { scans, results, whoOf };
