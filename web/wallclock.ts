const formats = new Map<string, Intl.DateTimeFormat>();
/** Cache the formatter for each explicit IANA zone. */
function partsFormat(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    formats.set(tz, f);
  }
  return f;
}

/** The wall clock of `tz` at instant `t`, as a UTC time stamp (its UTC fields are the wall clock's fields). */
export function wallOf(t: number, tz: string | undefined): number {
  const date = new Date(t);
  if (!Number.isFinite(date.getTime())) return NaN;
  if (!tz) return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds());
  const p: Record<string, number> = {};
  for (const x of partsFormat(tz).formatToParts(date)) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

const DAY = 86_400_000;
/** The offset of `tz` from UTC at instant `t` (ms). */
const offsetAt = (t: number, tz: string | undefined) => wallOf(t - (((t % 1000) + 1000) % 1000), tz) - (t - (((t % 1000) + 1000) % 1000));

/**
 * The first instant after `from` whose wall clock in `tz` reads `wall`. A time the clock skips (spring forward, 2:30)
 * is the time it skipped to (3:30); a time it shows twice (fall back, 1:30) is the first one after `from`. Null: none.
 */
export function instantOf(wall: number, from: number, tz: string | undefined): number | null {
  const offsets = new Set([offsetAt(wall - DAY, tz), offsetAt(wall, tz), offsetAt(wall + DAY, tz)]);
  const hits = [...offsets].map((o) => wall - o).filter((t) => offsetAt(t, tz) === wall - t).sort((a, b) => a - b);
  const at = hits.length ? hits.find((t) => t > from) : wall - offsetAt(wall - DAY, tz);
  return at !== undefined && at > from ? at : null;
}
