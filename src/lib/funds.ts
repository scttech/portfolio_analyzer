import { currentMix, deposit, type Mix } from './allocation';
import { isStock } from './categories';
import type { Holding } from './types';

export { isStock };

/** Keeps funds and cash, and spreads the value of individual stocks (plus new cash) toward the target mix. */
export function swapStocks(holdings: Holding[], mix: Mix, extraCash = 0) {
  const keep = holdings.filter((h) => !isStock(h));
  const stocks = holdings.filter(isStock);
  let value = 0;
  let income = 0;
  let gain = 0;
  let unpriced = 0;
  let noCost = 0;
  for (const h of stocks) {
    if (h.price === undefined) {
      unpriced++;
      continue;
    }
    value += h.shares * h.price;
    income += h.shares * (h.annualDividend ?? 0);
    if (h.costPerShare === undefined) noCost++;
    else gain += h.shares * (h.price - h.costPerShare);
  }
  const amounts = deposit(value + extraCash, currentMix(keep).values, mix);
  // Stocks without a price cannot be valued, so they stay rather than vanish.
  const unsold = stocks.filter((h) => h.price === undefined);
  return { keep: [...keep, ...unsold], stocks, value, income, gain, unpriced, noCost, amounts };
}
