// Counts requests over a rolling 24 hours. Alpha Vantage does not report what is
// left, so this only knows about requests made from this browser.
export const DAILY_LIMIT = 25;
const KEY = 'portfolio-analyzer:requests';
const DAY = 24 * 3_600_000;

let memory: number[] = []; // used if storage is blocked

function recent(now: number): number[] {
  let saved: unknown = memory;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    /* keep the in-memory copy */
  }
  return Array.isArray(saved) ? saved.filter((t) => typeof t === 'number' && now - t < DAY) : [];
}

function store(times: number[]) {
  memory = times;
  try {
    localStorage.setItem(KEY, JSON.stringify(times));
  } catch {
    /* kept in memory */
  }
}

export function usage(now = Date.now()) {
  const times = recent(now);
  const remaining = Math.max(DAILY_LIMIT - times.length, 0);
  return { remaining, nextAt: remaining ? undefined : new Date(Math.min(...times) + DAY) };
}

export function recordRequest(now = Date.now()) {
  store([...recent(now), now]);
}

/** The service says the limit is reached, whatever our own count says. */
export function markExhausted(now = Date.now()) {
  const times = recent(now);
  store([...times, ...Array<number>(Math.max(DAILY_LIMIT - times.length, 0)).fill(now)]);
}
