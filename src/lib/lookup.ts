// What every lookup does: count requests, save each answer and explain a failure.
import { LimitError } from './alphaVantage';
import { loadCache, mergeCaches, saveCache, type MarketCache } from './market';
import { updateFromMassive } from './massive';
import { markExhausted, recordRequest, usage } from './usage';

export const STORAGE_FULL = 'Browser storage is full, so some of these lookups will be lost when you leave this page.';

/** How many Alpha Vantage requests a lookup may make, counting each. Ask again for every lookup. */
export const requestBudget = () => ({ maxRequests: usage().remaining, onRequest: recordRequest });

/** What to say when a lookup throws. A refusal for the limit is remembered. */
export function failureMessage(e: unknown) {
  if (e instanceof LimitError) markExhausted();
  return `Stopped: ${(e as Error).message} Anything already fetched has been kept.`;
}

interface Listeners {
  /** The saved lookups changed. */
  onSaved?: (cache: MarketCache) => void;
  /** Alpha Vantage answered; answers counts them so far. */
  onAnswer?: (symbol: string, answers: number) => void;
}

/** One run of lookups. Keeps the newest answers even if the browser cannot save them. */
export function lookupSession({ onSaved, onAnswer }: Listeners = {}) {
  let latest = loadCache();
  let full = false;
  let answers = 0;
  return {
    get cache() {
      return latest;
    },
    get full() {
      return full;
    },
    get answers() {
      return answers;
    },
    /** Pass as a lookup's update callback: saves over what is stored now. */
    keep(next: MarketCache, symbol: string) {
      latest = mergeCaches(loadCache(), next);
      full = !saveCache(latest) || full;
      onSaved?.(latest);
      onAnswer?.(symbol, ++answers);
    },
    /** Prices and dividends from Massive. Does nothing without its key. */
    async massive(symbols: string[]) {
      const saved = await updateFromMassive(symbols, (next) => {
        latest = next;
        onSaved?.(next);
      });
      full = !saved || full;
      latest = mergeCaches(latest, loadCache());
    },
  };
}
