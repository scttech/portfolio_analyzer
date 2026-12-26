// How much of the dividend income rests on how few holdings.
import type { Holding } from './types';

export interface Source {
  symbol: string;
  holding: Holding;
  income: number;
  /** Fraction of all the income. */
  share: number;
  /** Fraction of the portfolio's value; absent without a price. */
  weight?: number;
}

export function concentration(holdings: Holding[]) {
  const value = holdings.reduce((s, h) => s + h.shares * (h.price ?? 0), 0);
  const paying = holdings.filter((h) => h.shares * (h.annualDividend ?? 0) > 0);
  const income = paying.reduce((s, h) => s + h.shares * h.annualDividend!, 0);
  const sources: Source[] = paying
    .map((h) => ({
      symbol: h.symbol,
      holding: h,
      income: h.shares * h.annualDividend!,
      share: (h.shares * h.annualDividend!) / income,
      weight: h.price !== undefined && value > 0 ? (h.shares * h.price) / value : undefined,
    }))
    .sort((a, b) => b.income - a.income || a.symbol.localeCompare(b.symbol));

  // The fewest holdings that together bring in half.
  let forHalf = 0;
  for (let running = 0; forHalf < sources.length && running < 0.5 - 1e-9; forHalf++) running += sources[forHalf].share;

  return {
    income,
    sources,
    forHalf,
    unknown: holdings.filter((h) => h.annualDividend === undefined).map((h) => h.symbol),
  };
}

/** Yearly income lost if the largest payers each cut by this fraction. */
export const incomeLost = (sources: Source[], count: number, cut: number) =>
  sources.slice(0, count).reduce((s, x) => s + x.income, 0) * cut;
