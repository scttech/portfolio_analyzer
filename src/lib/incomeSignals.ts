import type { MarketCache } from './market';
import { safety } from './safety';
import type { Holding } from './types';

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
