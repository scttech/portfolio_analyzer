export interface Scenario {
  name: string;
  /** Yearly price and dividend growth, in percent. */
  priceGrowth: number;
  dividendGrowth: number;
}

export const SCENARIOS: Scenario[] = [
  { name: 'Low', priceGrowth: 0, dividendGrowth: 0 },
  { name: 'Middle', priceGrowth: 4, dividendGrowth: 3 },
  { name: 'High', priceGrowth: 7, dividendGrowth: 6 },
];

export interface ProjectionSettings {
  years: number;
  reinvest: boolean;
  /** Growth rates for Low, Middle and High, in that order. */
  growth: { priceGrowth: number; dividendGrowth: number }[];
  /** Yearly swing in percent for the range of outcomes; unset to use the measured one. */
  swing?: number;
}

/** Saved settings with defaults for anything absent or damaged, such as in an old backup. */
export function readSettings(saved?: Partial<ProjectionSettings>) {
  const rate = (v: unknown, fallback: number) => (typeof v === 'number' && v >= -20 && v <= 30 ? v : fallback);
  const years = saved?.years;
  return {
    years: typeof years === 'number' && years >= 1 && years <= 50 ? Math.round(years) : 20,
    reinvest: typeof saved?.reinvest === 'boolean' ? saved.reinvest : true,
    swing: typeof saved?.swing === 'number' && saved.swing >= 0 && saved.swing <= 60 ? saved.swing : undefined,
    scenarios: SCENARIOS.map((s, i) => ({
      name: s.name,
      priceGrowth: rate(saved?.growth?.[i]?.priceGrowth, s.priceGrowth),
      dividendGrowth: rate(saved?.growth?.[i]?.dividendGrowth, s.dividendGrowth),
    })),
  };
}

export interface ProjectionInput {
  value: number;
  /** Dividend yield today, in percent. */
  yieldPct: number;
  monthly: number;
  years: number;
  reinvest: boolean;
}

export interface YearPoint {
  year: number;
  value: number;
  /** Dividends per year at the rate reached by then. */
  income: number;
  /** Starting value plus contributions. */
  invested: number;
  /** Dividends taken as cash so far. */
  paidOut: number;
}

/** Month by month: prices and dividends grow, contributions and (optionally) dividends buy more. */
export function project(input: ProjectionInput, s: Scenario): YearPoint[] {
  const priceStep = (1 + s.priceGrowth / 100) ** (1 / 12);
  const y0 = input.yieldPct / 100;
  let price = 1;
  let shares = input.value;
  let invested = input.value;
  let paidOut = 0;
  const points: YearPoint[] = [{ year: 0, value: input.value, income: input.value * y0, invested, paidOut }];

  for (let month = 1; month <= input.years * 12; month++) {
    price *= priceStep;
    const perShare = (y0 * (1 + s.dividendGrowth / 100) ** Math.floor((month - 1) / 12)) / 12;
    const dividends = shares * perShare;
    if (input.reinvest) shares += dividends / price;
    else paidOut += dividends;
    shares += input.monthly / price;
    invested += input.monthly;
    if (month % 12 === 0) {
      const year = month / 12;
      const income = shares * y0 * (1 + s.dividendGrowth / 100) ** year;
      points.push({ year, value: shares * price, income, invested, paidOut });
    }
  }
  return points;
}
