// Feeds saved weekly history into the statistics, for the Risk tab and the overview.
import { positions } from './lookThrough';
import { paymentsOf, type MarketCache } from './market';
import { analyze, weeklyReturns, type Asset } from './risk';
import type { Holding } from './types';

/** A total US market fund to compare against. */
export const MARKET = 'VTI';

/** Total return series; one-time dividends count here, since they were money received. */
function returnsOf(cache: MarketCache, symbol: string) {
  const entry = cache[symbol];
  const payments = entry?.payments;
  const all = payments && entry.adjusted ? payments : paymentsOf(entry);
  return weeklyReturns(entry?.weeks ?? [], all);
}

export function portfolioRisk(holdings: Holding[], cache: MarketCache) {
  const { positions: list, unpriced } = positions(holdings, cache);
  const assets: Asset[] = list.map((p) => {
    if (p.kind !== 'cash') return { symbol: p.symbol, value: p.value, returns: returnsOf(cache, p.symbol) };
    const held = holdings.filter((h) => h.symbol === p.symbol);
    const income = held.reduce((s, h) => s + (h.annualDividend ?? 0) * h.shares, 0);
    return { symbol: p.symbol, value: p.value, returns: income / p.value };
  });
  const result = analyze(assets, returnsOf(cache, MARKET));
  const value = list.reduce((s, p) => s + p.value, 0);
  return { list, unpriced, result, covered: result ? result.total / value : 0 };
}
