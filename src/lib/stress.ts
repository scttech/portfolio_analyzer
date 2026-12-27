// "What if" arithmetic on today's holdings. The scenarios are round numbers to
// think with, not forecasts and not a replay of any particular year.
import { categoryOf } from './categories';
import type { MarketCache } from './market';
import { safety } from './safety';
import type { Holding } from './types';

/** Each a fraction of change: -0.35 is a 35% fall. */
export interface Shock {
  stockPrice: number;
  bondPrice: number;
  stockDividend: number;
  cashRate: number;
}

export const SCENARIOS = {
  correction: { label: 'Market correction', stockPrice: -0.15, bondPrice: 0, stockDividend: -0.05, cashRate: 0 },
  bear: { label: 'Bear market', stockPrice: -0.35, bondPrice: -0.03, stockDividend: -0.1, cashRate: -0.5 },
  crash: { label: 'Severe crash', stockPrice: -0.5, bondPrice: -0.05, stockDividend: -0.25, cashRate: -0.75 },
  rising: { label: 'Rising interest rates', stockPrice: -0.2, bondPrice: -0.12, stockDividend: 0, cashRate: 0.25 },
  falling: { label: 'Falling interest rates', stockPrice: 0, bondPrice: 0.08, stockDividend: 0, cashRate: -0.6 },
} satisfies Record<string, Shock & { label: string }>;

export type ScenarioKey = keyof typeof SCENARIOS;

/** How a holding is shocked. Anything not known to be bonds or cash is taken as stock. */
export type Kind = 'Stocks' | 'Bonds' | 'Cash';
export const kindOf = (h: Holding): Kind => {
  const category = categoryOf(h);
  return h.cash || category === 'cash' ? 'Cash' : category === 'bonds' ? 'Bonds' : 'Stocks';
};

export interface Stressed {
  symbol: string;
  kind: Kind;
  value: number;
  valueAfter: number;
  income: number;
  incomeAfter: number;
  /** Taken to stop paying because of its dividend warning signs. */
  stopped: boolean;
}

export function stress(holdings: Holding[], shock: Shock, stopWarned: boolean, cache: MarketCache, now = new Date()) {
  const rows: Stressed[] = holdings.map((h) => {
    const kind = kindOf(h);
    const value = h.shares * (h.price ?? 0);
    const income = h.shares * (h.annualDividend ?? 0);
    // Cash and T-bill funds hold their price; what they earn moves with rates.
    const price = kind === 'Stocks' ? shock.stockPrice : kind === 'Bonds' ? shock.bondPrice : 0;
    // Bond interest is fixed by the bonds held, so it is left as it is.
    const paid = kind === 'Stocks' ? shock.stockDividend : kind === 'Cash' ? shock.cashRate : 0;
    const stopped = stopWarned && kind !== 'Cash' && income > 0 && safety(cache[h.symbol], h.price, now)?.level === 'warning';
    return {
      symbol: h.symbol,
      kind,
      value,
      valueAfter: value * (1 + price),
      income,
      incomeAfter: stopped ? 0 : income * (1 + paid),
      stopped,
    };
  });
  const sum = (pick: (r: Stressed) => number) => rows.reduce((s, r) => s + pick(r), 0);
  return {
    rows,
    value: sum((r) => r.value),
    valueAfter: sum((r) => r.valueAfter),
    income: sum((r) => r.income),
    incomeAfter: sum((r) => r.incomeAfter),
    unpriced: holdings.filter((h) => h.price === undefined).map((h) => h.symbol),
    noDividend: holdings.filter((h) => h.annualDividend === undefined).length,
  };
}
