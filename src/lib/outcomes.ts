// A range of outcomes: many random runs around one growth assumption. Past prices
// set only how rough the ride is, never how fast things grow.
import type { ProjectionInput, Scenario } from './projection';

export const ASSUMED_SWING = 15;
export const RUNS = 1000;
/** How much of a price's gap from the expected path shows up in dividends. */
export const DIVIDEND_LINK = 0.5;
const BLOCK = 4;

/** Small seeded generator, so the same inputs always show the same figures. */
function random(seed: number) {
  return () => {
    let t = (seed = (seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Monthly surprises averaging zero with a spread of one: four past weeks in a row
 * when there is history, so that bad stretches stay together, else a bell curve.
 */
function shocks(weekly: number[] | undefined, next: () => number): () => number {
  if (weekly && weekly.length >= BLOCK) {
    const logs = weekly.map((r) => Math.log1p(r));
    const mean = logs.reduce((s, v) => s + v, 0) / logs.length;
    const sd = Math.sqrt(logs.reduce((s, v) => s + (v - mean) ** 2, 0) / (logs.length - 1));
    if (sd > 0) {
      return () => {
        const start = Math.floor(next() * logs.length);
        let sum = 0;
        for (let i = 0; i < BLOCK; i++) sum += logs[(start + i) % logs.length] - mean;
        return sum / (sd * Math.sqrt(BLOCK));
      };
    }
  }
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

export interface Band {
  year: number;
  invested: number;
  /** One run in ten ended lower than low, and one in ten higher than high. */
  value: { low: number; middle: number; high: number };
  income: { low: number; middle: number; high: number };
}

const band = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.round(p * (sorted.length - 1))];
  return { low: at(0.1), middle: at(0.5), high: at(0.9) };
};

export function simulate(
  input: ProjectionInput,
  s: Scenario,
  /** Yearly swing in percent. */
  swing: number,
  weekly?: number[],
  { runs = RUNS, goal }: { runs?: number; goal?: number } = {},
) {
  const shock = shocks(weekly, random(1));
  const size = swing / 100 / Math.sqrt(12);
  const trendStep = (1 + s.priceGrowth / 100) ** (1 / 12);
  const y0 = input.yieldPct / 100;
  const values = Array.from({ length: input.years }, () => [] as number[]);
  const incomes = Array.from({ length: input.years }, () => [] as number[]);
  let behind = 0;
  let reached = 0;

  for (let run = 0; run < runs; run++) {
    let price = 1;
    let trend = 1;
    let shares = input.value;
    let paidOut = 0;
    // Dividends lag prices: reset once a year from how far prices are off course.
    let health = 1;
    let income = 0;
    for (let month = 1; month <= input.years * 12; month++) {
      trend *= trendStep;
      price *= trendStep * Math.exp(shock() * size);
      const grown = (1 + s.dividendGrowth / 100) ** Math.floor((month - 1) / 12);
      const dividends = (shares * y0 * grown * health) / 12;
      if (input.reinvest) shares += dividends / price;
      else paidOut += dividends;
      shares += input.monthly / price;
      if (month % 12 === 0) {
        const year = month / 12;
        health = (price / trend) ** DIVIDEND_LINK;
        income = shares * y0 * (1 + s.dividendGrowth / 100) ** year * health;
        values[year - 1].push(shares * price);
        incomes[year - 1].push(income);
      }
    }
    if (shares * price + paidOut < input.value + input.monthly * input.years * 12) behind++;
    if (goal && income / 12 >= goal) reached++;
  }

  const bands: Band[] = values.map((v, i) => ({
    year: i + 1,
    invested: input.value + input.monthly * 12 * (i + 1),
    value: band(v),
    income: band(incomes[i]),
  }));
  return {
    bands,
    /** Share of runs ending with less, dividends included, than was put in. */
    behind: behind / runs,
    reached: goal ? reached / runs : undefined,
  };
}
