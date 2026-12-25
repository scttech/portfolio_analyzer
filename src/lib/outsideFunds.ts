// Dividend funds you do not hold that a suggestion may also draw on.
import { LimitError } from './alphaVantage';
import { loadApiKey, loadMassiveKey } from './apiKey';
import { examplesFor } from './categories';
import { lookupProfiles } from './lookThrough';
import { loadCache, mergeCaches, refresh, saveCache, type MarketCache } from './market';
import { massiveClient, updateFromMassive, weeklyCloses } from './massive';
import { known } from './newMoney';
import type { Holding } from './types';
import { markExhausted, recordRequest, usage } from './usage';

/** Widely held dividend funds to choose from. They are examples, not recommendations. */
export const OUTSIDE_CHOICES =
  'SCHD VYM VIG DGRO DVY HDV SPYD SPHD NOBL SDY DGRW FDVV FDRR JEPI JEPQ DIVO VYMI SCHY IDV FIDI VDIGX'.split(' ');

/** Those considered until you choose your own. */
export const defaultOutside = (provider: 'any' | 'fidelity' = 'any') => examplesFor('dividend', provider);

/**
 * The chosen funds you do not hold, as holdings of no shares. Those without a saved
 * price and dividend cannot be considered and are listed in waiting.
 */
export function outsideHoldings(symbols: string[], held: Holding[], allHoldings: Holding[], cache: MarketCache) {
  const have = new Set(held.map((h) => h.symbol));
  const ready: Holding[] = [];
  const waiting: string[] = [];
  for (const symbol of symbols) {
    if (have.has(symbol)) continue;
    const { price, yieldPct } = known(symbol, allHoldings, cache);
    // No payments at all for a dividend fund means no data.
    if (!price || !yieldPct) waiting.push(symbol);
    else ready.push({ id: `outside-${symbol}`, symbol, shares: 0, price, annualDividend: (price * yieldPct) / 100, stock: false });
  }
  return { ready, waiting };
}

/** What a lookup could still add for these funds with the keys saved, and what it costs. */
export function pendingLookups(symbols: string[], cache: MarketCache, withHistory: boolean) {
  const alpha = !!loadApiKey().key;
  const massive = !!loadMassiveKey().key;
  let requests = 0;
  const pending = symbols.filter((s) => {
    const entry = cache[s];
    // Massive covers price and dividends for the funds it lists.
    const byMassive = massive && !entry?.massiveMissing;
    const price = entry?.price === undefined;
    const dividends = entry?.payments === undefined;
    const profile = alpha && entry?.profile === undefined;
    if (alpha) requests += Number(profile) + (byMassive ? 0 : Number(price) + Number(dividends));
    const history = withHistory && byMassive && !entry?.weeks;
    return ((byMassive || alpha) && (price || dividends)) || profile || history;
  });
  return { pending, requests };
}

/** Fetches prices, dividends, what each fund holds and, if asked, past prices. Returns notes. */
export async function lookupOutside(symbols: string[], withHistory: boolean) {
  const keep = (next: MarketCache) => void saveCache(mergeCaches(loadCache(), next));
  const limits = () => ({ maxRequests: usage().remaining, onRequest: recordRequest });
  let unknown: string[] = [];
  try {
    await updateFromMassive(
      symbols.filter((s) => loadCache()[s]?.price === undefined || loadCache()[s]?.payments === undefined),
      () => {},
    );
    const { key } = loadApiKey();
    if (key) {
      const cache = loadCache();
      const jobs = symbols
        .map((s) => ({ symbol: s, needPrice: cache[s]?.price === undefined, needDividends: cache[s]?.payments === undefined }))
        .filter((j) => j.needPrice || j.needDividends);
      ({ unknown } = await refresh(jobs, key, cache, keep, limits()));
      const profiles = symbols.filter((s) => !unknown.includes(s) && loadCache()[s]?.profile === undefined);
      await lookupProfiles(profiles, key, loadCache(), keep, limits());
    }
    const massive = loadMassiveKey().key;
    if (withHistory && massive) {
      const get = massiveClient(massive);
      for (const s of symbols) {
        const entry = loadCache()[s];
        if (entry?.weeks || entry?.massiveMissing) continue;
        keep({ [s]: { weeks: await weeklyCloses(get, s), weeksFetchedAt: new Date().toISOString() } });
      }
    }
  } catch (e) {
    if (e instanceof LimitError) markExhausted();
    return `Stopped: ${(e as Error).message} Anything already fetched has been kept.`;
  }
  if (unknown.length) return `No price found for: ${unknown.join(', ')}.`;
  return loadApiKey().key && usage().remaining === 0
    ? "Today's Alpha Vantage requests are used up. Run it again tomorrow for the rest."
    : '';
}
