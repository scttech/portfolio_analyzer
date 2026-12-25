// Plain statistics on weekly returns: how much holdings have swung and which move together.
import type { History, Payment } from './alphaVantage';

/** About a year. With less, the figures say more about that stretch than about the holding. */
export const MIN_WEEKS = 52;
const DAY = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** Return for each week, counting dividends that went ex during it. */
export function weeklyReturns(weeks: History, payments: Payment[] = []) {
  const out = new Map<string, number>();
  for (let i = 1; i < weeks.length; i++) {
    const [previous, before] = weeks[i - 1];
    const [week, close] = weeks[i];
    const from = addDays(previous, 7);
    const to = addDays(week, 7);
    const paid = payments.reduce((s, p) => (p.exDate >= from && p.exDate < to ? s + p.amount : s), 0);
    out.set(week, (close + paid) / before - 1);
  }
  return out;
}

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;

function covariance(a: number[], b: number[]) {
  const ma = mean(a);
  const mb = mean(b);
  return a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0) / (a.length - 1);
}

/** From -1 (opposite) to 1 (in step); undefined for something that never moves. */
export function correlation(a: number[], b: number[]) {
  const spread = Math.sqrt(covariance(a, a) * covariance(b, b));
  return spread > 1e-12 ? covariance(a, b) / spread : undefined;
}

export interface Stats {
  /** Standard deviation of returns, per year. */
  swing: number;
  total: number;
  annual: number;
  /** Deepest fall from an earlier high, as a negative fraction. */
  drop: number;
  dropFrom?: string;
  dropTo?: string;
  worstWeek: number;
}

export function stats(returns: number[], weeks: string[]): Stats {
  let value = 1;
  let high = 1;
  let highAt = addDays(weeks[0], -7);
  let drop = 0;
  let dropFrom: string | undefined;
  let dropTo: string | undefined;
  returns.forEach((r, i) => {
    value *= 1 + r;
    if (value > high) [high, highAt] = [value, weeks[i]];
    else if (value / high - 1 < drop) [drop, dropFrom, dropTo] = [value / high - 1, highAt, weeks[i]];
  });
  return {
    swing: Math.sqrt(covariance(returns, returns) * 52),
    total: value - 1,
    annual: value ** (52 / returns.length) - 1,
    drop,
    dropFrom,
    dropTo,
    worstWeek: Math.min(...returns),
  };
}

export interface Asset {
  symbol: string;
  value: number;
  /** Weekly returns, or for cash its yearly yield as a fraction. */
  returns: Map<string, number> | number;
}

export interface Measured {
  symbol: string;
  value: number;
  /** Share of the measured value. */
  weight: number;
  /** Share of the portfolio's swings that come from this holding. */
  contribution: number;
  stats: Stats;
  /** How far it has tended to move for a 1% market move. */
  beta: number;
  cash: boolean;
}

export function analyze(assets: Asset[], market: Map<string, number>) {
  const usable = assets.filter((a) => typeof a.returns === 'number' || a.returns.size >= MIN_WEEKS);
  const moving = usable.filter((a): a is Asset & { returns: Map<string, number> } => typeof a.returns !== 'number');
  // Only weeks that everything measured has.
  const weeks = [...market.keys()].filter((w) => moving.every((a) => a.returns.has(w))).sort();
  const total = usable.reduce((s, a) => s + a.value, 0);
  if (!moving.length || weeks.length < MIN_WEEKS || !(total > 0)) return undefined;

  const series = usable.map((a) =>
    weeks.map((w) => (typeof a.returns === 'number' ? a.returns / 52 : a.returns.get(w)!)),
  );
  // As if today's mix had been held all along.
  const portfolio = weeks.map((_, i) => usable.reduce((s, a, j) => s + (a.value / total) * series[j][i], 0));
  const benchmark = weeks.map((w) => market.get(w)!);
  const marketVariance = covariance(benchmark, benchmark);
  const variance = covariance(portfolio, portfolio);
  const beta = (x: number[]) => (marketVariance > 0 ? covariance(x, benchmark) / marketVariance : 0);

  const holdings: Measured[] = usable.map((a, j) => ({
    symbol: a.symbol,
    value: a.value,
    weight: a.value / total,
    contribution: variance > 0 ? ((a.value / total) * covariance(series[j], portfolio)) / variance : 0,
    stats: stats(series[j], weeks),
    beta: beta(series[j]),
    cash: typeof a.returns === 'number',
  }));

  return {
    weeks,
    portfolio: { returns: portfolio, stats: stats(portfolio, weeks), beta: beta(portfolio) },
    market: { returns: benchmark, stats: stats(benchmark, weeks) },
    holdings,
    /** Weekly returns of what moves, for correlations. */
    series: new Map(usable.flatMap((a, j) => (typeof a.returns === 'number' ? [] : [[a.symbol, series[j]] as const]))),
    total,
    leftOut: assets.filter((a) => !usable.includes(a)).map((a) => a.symbol),
  };
}

export interface Pair {
  a: string;
  b: string;
  r: number;
}

/** Every pair, most alike first. */
export function pairs(series: Map<string, number[]>) {
  const list = [...series];
  const out: Pair[] = [];
  list.forEach(([a, x], i) => {
    for (const [b, y] of list.slice(i + 1)) {
      const r = correlation(x, y);
      if (r !== undefined) out.push({ a, b, r });
    }
  });
  return out.sort((x, y) => y.r - x.r);
}
