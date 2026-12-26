// A record of each current portfolio, one entry a month, and what moved its income.
import type { MarketCache } from './market';
import type { AppData, Holding, Snapshot } from './types';

export const monthOf = (date: string) => date.slice(0, 7);

export function snapshot(holdings: Holding[], date: string): Snapshot {
  const unpriced = holdings.filter((h) => h.price === undefined).length;
  return {
    date,
    value: Math.round(holdings.reduce((s, h) => s + h.shares * (h.price ?? 0), 0) * 100) / 100,
    ...(unpriced > 0 && { unpriced }),
    holdings: holdings.map((h) => [h.symbol, h.shares, h.annualDividend ?? null]),
  };
}

const same = (a: Snapshot, b: Snapshot) =>
  a.value === b.value && a.unpriced === b.unpriced && JSON.stringify(a.holdings) === JSON.stringify(b.holdings);

/**
 * Puts today's figures into each current portfolio's history, replacing this month's
 * entry. Returns the same object when nothing changed.
 */
export function recordHistory(data: AppData, date: string): AppData {
  let changed = false;
  const portfolios = data.portfolios.map((p) => {
    if (p.kind !== 'current' || !p.holdings.length) return p;
    const history = p.history ?? [];
    const last = history[history.length - 1];
    const next = snapshot(p.holdings, date);
    const thisMonth = last && monthOf(last.date) === monthOf(date);
    // A clock set back must not add entries out of order.
    if (last && ((thisMonth && same(last, next)) || monthOf(last.date) > monthOf(date))) return p;
    changed = true;
    return { ...p, history: [...(thisMonth ? history.slice(0, -1) : history), next] };
  });
  return changed ? { ...data, portfolios } : data;
}

export function removeMonth(data: AppData, ids: string[], month: string): AppData {
  return {
    ...data,
    portfolios: data.portfolios.map((p) =>
      ids.includes(p.id) && p.history ? { ...p, history: p.history.filter((s) => monthOf(s.date) !== month) } : p,
    ),
  };
}

const incomeOf = (s: Snapshot) => s.holdings.reduce((sum, [, shares, dividend]) => sum + shares * (dividend ?? 0), 0);

export interface Change {
  /** Companies and funds paying more or less a share. */
  raised: number;
  /** Shares bought or sold. */
  traded: number;
  /** Figures that were not known before, and accounts not recorded before. */
  other: number;
}

/** Splits the change in yearly income between two entries; the parts add up to it. */
export function changes(before: Snapshot, after: Snapshot, cache: MarketCache = {}): Change {
  const out = { raised: 0, traded: 0, other: 0 };
  const old = new Map(before.holdings.map(([symbol, shares, dividend]) => [symbol, { shares, dividend }]));
  for (const [symbol, shares, dividend] of after.holdings) {
    const was = old.get(symbol);
    old.delete(symbol);
    if (!was) {
      out.traded += shares * (dividend ?? 0);
      continue;
    }
    let { shares: held, dividend: paid } = was;
    // A split changes both figures without changing the income.
    const factor = (cache[symbol]?.splits ?? [])
      .filter((s) => s.date > before.date && s.date <= after.date)
      .reduce((f, s) => f * s.factor, 1);
    if (factor !== 1 && Math.abs(shares - held * factor) < Math.abs(shares - held)) {
      held *= factor;
      if (paid !== null) paid /= factor;
    }
    if (paid === null || dividend === null) out.other += shares * (dividend ?? 0) - held * (paid ?? 0);
    else {
      out.raised += held * (dividend - paid);
      out.traded += (shares - held) * dividend;
    }
  }
  for (const { shares, dividend } of old.values()) out.traded -= shares * (dividend ?? 0);
  return out;
}

export interface MonthRow {
  month: string;
  value: number;
  income: number;
  /** Against the row before; absent on the first. */
  change?: Change & { total: number };
  /** Some price or dividend was missing. */
  incomplete: boolean;
}

/** One row a month across the accounts given. An account keeps its last figures until it has newer ones. */
export function monthRows(histories: Snapshot[][], cache: MarketCache = {}): MonthRow[] {
  const months = [...new Set(histories.flat().map((s) => monthOf(s.date)))].sort();
  return months.map((month, i) => {
    const row: MonthRow = { month, value: 0, income: 0, incomplete: false };
    const change = { raised: 0, traded: 0, other: 0 };
    for (const history of histories) {
      const now = history.filter((s) => monthOf(s.date) <= month).at(-1);
      if (!now) continue;
      const before = history.filter((s) => monthOf(s.date) < month).at(-1);
      row.value += now.value;
      row.income += incomeOf(now);
      row.incomplete ||= Boolean(now.unpriced) || now.holdings.some(([, , d]) => d === null);
      if (!before) change.other += incomeOf(now);
      else if (before !== now) {
        const moved = changes(before, now, cache);
        change.raised += moved.raised;
        change.traded += moved.traded;
        change.other += moved.other;
      }
    }
    if (i > 0) row.change = { ...change, total: change.raised + change.traded + change.other };
    return row;
  });
}
