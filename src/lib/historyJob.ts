// Fetching two years of prices takes minutes at five requests a minute, so the
// work lives here and carries on while you look at other tabs.
import { loadMassiveKey } from './apiKey';
import { isFresh, loadCache, mergeCaches, saveCache, type MarketEntry } from './market';
import { massiveClient, updateFromMassive, weeklyCloses } from './massive';

export const HISTORY_TTL_HOURS = 24 * 30;

/** Symbols Massive does not list are never asked for. */
export const needsHistory = (entry: MarketEntry | undefined, now = new Date()) =>
  !entry?.massiveMissing && !isFresh(entry?.weeksFetchedAt, HISTORY_TTL_HOURS, now);

export interface JobState {
  running: boolean;
  done: number;
  total: number;
  message: string;
}

let state: JobState = { running: false, done: 0, total: 0, message: '' };
let stopped = false;
const listeners = new Set<() => void>();

function set(patch: Partial<JobState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const jobState = () => state;
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const stopHistory = () => {
  stopped = true;
  set({ message: 'Stopping after the current request…' });
};

export async function fetchHistory(symbols: string[]) {
  const { key } = loadMassiveKey();
  if (!key || state.running) return;
  stopped = false;
  set({ running: true, done: 0, total: 0, message: 'Getting latest prices and dividends…' });
  try {
    // Dividends are part of the return, and this also says which symbols Massive lists.
    const cache = loadCache();
    const stale = symbols.filter((s) => !cache[s]?.massiveMissing && !isFresh(cache[s]?.dividendsFetchedAt, HISTORY_TTL_HOURS));
    await updateFromMassive(stale, () => {});

    const wanted = symbols.filter((s) => needsHistory(loadCache()[s]));
    set({ total: wanted.length, message: '' });
    const get = massiveClient(key);
    let full = false;
    for (const symbol of wanted) {
      if (stopped) break;
      const weeks = await weeklyCloses(get, symbol);
      const next = mergeCaches(loadCache(), { [symbol]: { weeks, weeksFetchedAt: new Date().toISOString() } });
      full = !saveCache(next) || full;
      set({ done: state.done + 1 });
    }
    set({ message: full ? 'Browser storage is full, so some history could not be saved.' : '' });
  } catch (e) {
    set({ message: `Stopped: ${(e as Error).message} Anything already fetched has been kept.` });
  }
  set({ running: false });
}
