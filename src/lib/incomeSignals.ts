import type { MarketCache } from './market';
import { safety } from './safety';
import type { Holding } from './types';

/**
 * The holdings with signals and the income behind them. A payer that has stopped
 * is named even though it now brings in nothing.
 */
export function flaggedIncome(holdings: Holding[], cache: MarketCache, now = new Date()) {
  const out = { warning: { symbols: [] as string[], income: 0 }, watch: { symbols: [] as string[], income: 0 } };
  for (const h of holdings) {
    const level = h.cash ? undefined : safety(cache[h.symbol], h.price, now)?.level;
    if (level !== 'warning' && level !== 'watch') continue;
    if (!out[level].symbols.includes(h.symbol)) out[level].symbols.push(h.symbol);
    out[level].income += h.shares * (h.annualDividend ?? 0);
  }
  return out;
}

/** A portfolio's yearly dividend income, split by what the safety signals say about its source. */
export function incomeSignals(holdings: Holding[], cache: MarketCache, now = new Date()) {
  const out = { warning: 0, watch: 0, ok: 0, unchecked: 0 };
  for (const h of holdings) {
    const income = h.cash ? 0 : h.shares * (h.annualDividend ?? 0);
    const level = income ? safety(cache[h.symbol], h.price, now)?.level : undefined;
    out[level && level !== 'unknown' ? level : 'unchecked'] += income;
  }
  return out;
}
