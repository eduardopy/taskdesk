// Scheduled jobs in the person's time zone (#1170): "Every day 9:00" is 9:00 where the person is, not where the server
// is. Like reminders (#949), the app sends its time zone (`tz`): the job keeps the one it was made or edited in
// (WorkflowJob.tz); a job without one (made before, or by an agent) follows the person's current zone (Settings
// `timeZone`, which the app reports on start); without that the server's own zone, as before.
import { isMultiplayer } from './people.ts';
import { getSettings } from './settings.ts';
import { listTasks, updateTask } from './store.ts';
import { instantOf, wallOf } from '../web/wallclock.ts';

/** A time zone name this server knows ("America/Los_Angeles"), else null. */
export function zoneOrNull(tz: unknown): string | null {
  if (typeof tz !== 'string' || !tz.trim() || tz.length > 64) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Next time (ms) a 5-field cron matches, after `from`, on the wall clock of `tz` (the server's zone when none or
 *  unknown). Null when the cron is invalid. */
export function nextCron(expr: string, from: number, tz?: string | null): number | null {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const parse = (field: string, min: number, max: number): Set<number> | null => {
    const out = new Set<number>();
    for (const part of field.split(',')) {
      const m = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
      if (!m) return null;
      const step = m[2] ? Number(m[2]) : 1;
      let lo = min;
      let hi = max;
      if (m[1] !== '*') {
        const [a, b] = m[1].split('-').map(Number);
        lo = a;
        hi = b ?? (m[2] ? max : a);
      }
      if (step < 1 || lo < min || hi > max || lo > hi) return null;
      for (let v = lo; v <= hi; v += step) out.add(v);
    }
    return out;
  };
  const min = parse(f[0], 0, 59);
  const hour = parse(f[1], 0, 23);
  const dom = parse(f[2], 1, 31);
  const mon = parse(f[3], 1, 12);
  const dow = parse(f[4].replace(/\b7\b/g, '0'), 0, 6);
  if (!min || !hour || !dom || !mon || !dow) return null;
  const domAny = f[2] === '*';
  const dowAny = f[4] === '*';
  const zone = zoneOrNull(tz) ?? undefined;
  // Walk the wall clock (a UTC date whose fields are the zone's), then turn the match into an instant.
  const d = new Date(wallOf(from, zone));
  d.setUTCSeconds(0, 0);
  d.setUTCMinutes(d.getUTCMinutes() + 1);
  for (let i = 0; i < 200_000; i++) {
    if (!mon.has(d.getUTCMonth() + 1)) {
      d.setUTCMonth(d.getUTCMonth() + 1, 1);
      d.setUTCHours(0, 0, 0, 0);
      continue;
    }
    const dayOk = domAny && dowAny ? true : domAny ? dow.has(d.getUTCDay()) : dowAny ? dom.has(d.getUTCDate()) : dom.has(d.getUTCDate()) || dow.has(d.getUTCDay());
    if (!dayOk) {
      d.setUTCDate(d.getUTCDate() + 1);
      d.setUTCHours(0, 0, 0, 0);
      continue;
    }
    if (!hour.has(d.getUTCHours())) {
      d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0);
      continue;
    }
    if (!min.has(d.getUTCMinutes())) {
      d.setUTCMinutes(d.getUTCMinutes() + 1, 0, 0);
      continue;
    }
    const at = instantOf(d.getTime(), from, zone);
    if (at !== null) return at;
    d.setUTCMinutes(d.getUTCMinutes() + 1, 0, 0);
  }
  return null;
}

/** The person's current time zone (Settings `timeZone`, reported by their app), else null. `owner`: a task's owner. */
export function personZone(owner?: string | null): string | null {
  try {
    return zoneOrNull(getSettings(isMultiplayer() ? (owner ?? null) : null).timeZone);
  } catch {
    // Not a person of this server (any more).
    return null;
  }
}

/** The time zone a job of this task runs in: its own (set when it was made or edited in the app), else the person's
 *  current one, else null (the server's). */
export function jobZone(task: { owner?: string | null }, job: { tz?: string | null }): string | null {
  return zoneOrNull(job.tz) ?? personZone(task.owner);
}

/** A time for an activity row: "Mon 21 Nov, 09:00", in `tz`, else the server's zone. */
export function timeLabel(at: number, tz?: unknown): string {
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  const zone = zoneOrNull(tz);
  return new Date(at).toLocaleString('en-GB', zone ? { ...opts, timeZone: zone } : opts);
}

/**
 * The person's app reported a new time zone: their jobs without a zone of their own plan their next run on its wall
 * clock now (not only after the next run). A run that is already due, a paused job and a job with its own zone stay.
 */
export function replanJobs(owner: string | null, now = Date.now()): number {
  let n = 0;
  for (const t of listTasks()) {
    if (isMultiplayer() && (t.owner ?? null) !== owner) continue;
    const jobs = t.workflow?.jobs;
    if (!jobs?.length) continue;
    let changed = false;
    const next = jobs.map((j) => {
      if (j.paused || zoneOrNull(j.tz) || j.nextRunAt <= now) return j;
      const at = nextCron(j.cron, now, jobZone(t, j));
      if (at === null || at === j.nextRunAt) return j;
      changed = true;
      n++;
      return { ...j, nextRunAt: at };
    });
    if (changed) updateTask(t.id, { workflow: { jobs: next } });
  }
  return n;
}
