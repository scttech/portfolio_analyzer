import { historyStart, readDividends, readSplits } from './alphaVantage';
import { needsSplits } from './dividendGrowth';
import { DIVIDEND_TTL_HOURS, isFresh, requester, type MarketCache, type MarketEntry } from './market';

const needsDividends = (e: MarketEntry | undefined, now: Date) =>
  !e?.longHistory || !isFresh(e.dividendsFetchedAt, DIVIDEND_TTL_HOURS, now);

/** Requests still needed for one symbol, as far as can be told before asking. */
export const dividendSteps = (e: MarketEntry | undefined, now = new Date()) =>
  Number(needsDividends(e, now)) + Number(needsSplits(e, now));

/** Fetches payment history, then splits for those whose payments jump. */
export async function lookupDividends(
  symbols: string[],
  apiKey: string,
  cache: MarketCache,
  onUpdate: (cache: MarketCache, symbol: string) => void,
  options: Parameters<typeof requester>[1] = {},
) {
  const { call, spent } = requester(apiKey, options);
  let current = cache;
  const store = (symbol: string, patch: MarketEntry) => {
    current = { ...current, [symbol]: { ...current[symbol], ...patch } };
    onUpdate(current, symbol);
  };

  for (const symbol of new Set(symbols)) {
    if (spent()) break;
    if (needsDividends(current[symbol], new Date())) {
      const json = await call('DIVIDENDS', symbol);
      const now = new Date();
      const from = historyStart(now);
      const payments = readDividends(json).filter((p) => p.exDate >= from);
      store(symbol, { payments, dividendsFetchedAt: now.toISOString(), longHistory: true, adjusted: undefined });
    }
    if (needsSplits(current[symbol]) && !spent()) {
      const splits = readSplits(await call('SPLITS', symbol));
      store(symbol, { splits, splitsFetchedAt: new Date().toISOString() });
    }
  }
}
