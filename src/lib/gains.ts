// What holdings have made against what was paid for them. Price only: dividends
// already received and anything since sold are not known.
import type { Holding } from './types';

export interface Gain {
  symbol: string;
  cost: number;
  value: number;
  gain: number;
  /** Gain as a fraction of cost; absent when nothing was paid. */
  change?: number;
  income?: number;
  /** Yearly dividends against today's value, and against what was paid. */
  yieldNow?: number;
  yieldOnCost?: number;
}

const ratio = (top: number, bottom: number) => (bottom > 0 ? top / bottom : undefined);

export function gains(holdings: Holding[]) {
  const rows: Gain[] = [];
  const noCost: string[] = [];
  const noPrice: string[] = [];
  // Cash is always worth what was put in.
  for (const h of holdings.filter((x) => !x.cash)) {
    if (h.price === undefined) noPrice.push(h.symbol);
    else if (h.costPerShare === undefined) noCost.push(h.symbol);
    else {
      const cost = h.shares * h.costPerShare;
      const value = h.shares * h.price;
      const income = h.annualDividend === undefined ? undefined : h.shares * h.annualDividend;
      rows.push({
        symbol: h.symbol,
        cost,
        value,
        gain: value - cost,
        change: ratio(value - cost, cost),
        income,
        yieldNow: income === undefined ? undefined : ratio(income, value),
        yieldOnCost: income === undefined ? undefined : ratio(income, cost),
      });
    }
  }
  const sum = (list: Gain[], pick: (g: Gain) => number) => list.reduce((s, g) => s + pick(g), 0);
  const cost = sum(rows, (g) => g.cost);
  const value = sum(rows, (g) => g.value);
  // Yields compare like with like, so holdings with no dividend figure stay out of both sides.
  const paid = rows.filter((g) => g.income !== undefined);
  const income = sum(paid, (g) => g.income!);
  return {
    rows,
    noCost,
    noPrice,
    total: {
      cost,
      value,
      gain: value - cost,
      change: ratio(value - cost, cost),
      income,
      yieldNow: ratio(income, sum(paid, (g) => g.value)),
      yieldOnCost: ratio(income, sum(paid, (g) => g.cost)),
    },
  };
}
