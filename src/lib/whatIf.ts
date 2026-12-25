import type { Holding } from './types';

/** A holding reduced to what a yield what-if needs: dollars and the yield on them. */
export interface Line {
  symbol: string;
  value: number;
  price: number;
  /** As a fraction, so 0.035 is 3.5%. */
  yield: number;
}

/** Holdings without a price or a dividend figure cannot take part. */
export function lines(holdings: Holding[]) {
  const usable: Line[] = [];
  const left: string[] = [];
  for (const h of holdings) {
    if (!h.price || h.annualDividend === undefined) left.push(h.symbol);
    else usable.push({ symbol: h.symbol, value: h.shares * h.price, price: h.price, yield: h.annualDividend / h.price });
  }
  return { usable, left };
}

export function totals(rows: { value: number; yield: number }[]) {
  const value = rows.reduce((s, r) => s + r.value, 0);
  const income = rows.reduce((s, r) => s + r.value * r.yield, 0);
  return { value, income, yield: value > 0 ? income / value : 0 };
}

/** Rounds up to 1, 2 or 5 times a power of ten. */
function round(n: number) {
  const power = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].find((m) => m * power >= n)! * power;
}

/**
 * How far a slider runs and in what steps: at least to double the holding or to the
 * size of the portfolio, and further if a larger balance was typed.
 */
export function sliderRange(value: number, portfolio: number, balance: number) {
  const usual = round(Math.max(value * 2, portfolio, 1000));
  return { max: balance > usual ? round(balance) : usual, step: round(usual / 500) };
}

/**
 * Dollars to add at one yield to bring the whole up to the target.
 * Zero if it is there already; undefined if no amount at this yield would do it.
 */
export function needed(total: { value: number; income: number }, lineYield: number, target: number): number | undefined {
  const short = target * total.value - total.income;
  if (short <= 0.005) return 0;
  return lineYield > target ? short / (lineYield - target) : undefined;
}
