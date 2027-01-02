import { apiSymbol, readProfile, type FundProfile } from './alphaVantage';
import { DETAIL_TTL_HOURS, overlap } from './fundCompare';
import { isStock } from './funds';
import { isFresh, requester, type MarketCache, type MarketEntry } from './market';
import type { Holding } from './types';

export interface Position {
  symbol: string;
  value: number;
  /** Fund data if there is any; null when looked up and there is none. */
  profile?: FundProfile | null;
  kind: 'stock' | 'fund' | 'cash';
}

/** One line per symbol with its value and what is known about it. */
export function positions(holdings: Holding[], cache: MarketCache) {
  const bySymbol = new Map<string, Position>();
  const unpriced: string[] = [];
  for (const h of holdings) {
    const price = h.cash ? 1 : h.price;
    if (price === undefined) {
      unpriced.push(h.symbol);
      continue;
    }
    const value = h.shares * price;
    if (!(value > 0)) continue;
    const profile = h.cash ? undefined : cache[h.symbol]?.profile;
    // Fund data settles the guess, unless the user has said it is a stock.
    const kind = h.cash ? 'cash' : h.stock === true || (isStock(h) && !profile) ? 'stock' : 'fund';
    const seen = bySymbol.get(h.symbol);
    if (seen) seen.value += value;
    else bySymbol.set(h.symbol, { symbol: h.symbol, value, kind, profile });
  }
  return { positions: [...bySymbol.values()].sort((a, b) => b.value - a.value), unpriced };
}

/** Funds still to be looked up, largest first. */
export const fundsToFetch = (list: Position[], cache: MarketCache, now = new Date()) =>
  list.filter((p) => p.kind === 'fund' && !isFresh(cache[p.symbol]?.profileFetchedAt, DETAIL_TTL_HOURS, now)).map((p) => p.symbol);

export async function lookupProfiles(
  symbols: string[],
  apiKey: string,
  cache: MarketCache,
  onUpdate: (cache: MarketCache, symbol: string) => void,
  options: Parameters<typeof requester>[1] = {},
) {
  const { call, spent } = requester(apiKey, options);
  let current = cache;
  for (const symbol of symbols) {
    if (spent()) break;
    const patch: MarketEntry = {
      profile: readProfile(await call('ETF_PROFILE', symbol)) ?? null,
      profileFetchedAt: new Date().toISOString(),
    };
    current = { ...current, [symbol]: { ...current[symbol], ...patch } };
    onUpdate(current, symbol);
  }
}

export interface Company {
  symbol: string;
  name: string;
  total: number;
  direct: number;
  funds: { symbol: string; amount: number }[];
}

export function exposure(list: Position[]) {
  const companies = new Map<string, Company>();
  const of = (raw: string) => {
    const symbol = apiSymbol(raw); // BRK.B and BRK-B are one company
    let c = companies.get(symbol);
    if (!c) companies.set(symbol, (c = { symbol, name: '', total: 0, direct: 0, funds: [] }));
    return c;
  };
  let stocks = 0;
  let throughFunds = 0;
  let other = 0;
  let cash = 0;
  let unknown = 0;

  for (const p of list) {
    if (p.kind === 'cash') cash += p.value;
    else if (p.kind === 'stock') {
      const c = of(p.symbol);
      c.direct += p.value;
      c.total += p.value;
      stocks += p.value;
    } else if (!p.profile?.holdings.length) unknown += p.value;
    else {
      let listed = 0;
      for (const [symbol, weight, name] of p.profile.holdings) {
        const c = of(symbol);
        const amount = p.value * weight;
        c.name ||= name;
        c.total += amount;
        const from = c.funds.find((f) => f.symbol === p.symbol);
        if (from) from.amount += amount;
        else c.funds.push({ symbol: p.symbol, amount });
        listed += amount;
      }
      throughFunds += listed;
      other += Math.max(p.value - listed, 0);
    }
  }
  for (const c of companies.values()) c.funds.sort((a, b) => b.amount - a.amount);
  return {
    companies: [...companies.values()].sort((a, b) => b.total - a.total),
    total: list.reduce((s, p) => s + p.value, 0),
    stocks,
    throughFunds,
    /** Inside funds but not a listed symbol: bonds, fund cash, futures and the like. */
    other,
    cash,
    /** In funds with no holdings data. */
    unknown,
  };
}

/** The percent two funds must share to count as largely the same, unless you choose another. */
export const OVERLAP_LIMIT = 40;

/** Your limit as a fraction. Anything that is not a sensible percent gives the usual one. */
export const duplicateOverlap = (percent: number | undefined) =>
  (percent !== undefined && percent > 0 && percent <= 100 ? percent : OVERLAP_LIMIT) / 100;

/** Pairs of your funds that largely hold the same things, most alike first. */
export function duplicates(list: Position[], atLeast = duplicateOverlap(undefined)) {
  const funds = list.filter((p) => p.profile?.holdings.length && p.kind === 'fund');
  return funds
    .flatMap((a, i) =>
      funds.slice(i + 1).map((b) => ({ a, b, weight: overlap(a.profile!, b.profile!).weight })),
    )
    .filter((x) => x.weight >= atLeast)
    .sort((x, y) => y.weight - x.weight);
}

/** What the funds charge each year at today's values. Stocks and cash have no expense ratio here. */
export function fees(list: Position[]) {
  const funds = list.filter((p) => p.kind === 'fund');
  const rows = funds
    .flatMap((p) => {
      const ratio = p.profile?.expenseRatio;
      return ratio === undefined ? [] : [{ symbol: p.symbol, value: p.value, ratio, cost: p.value * ratio }];
    })
    .sort((a, b) => b.cost - a.cost);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const covered = rows.reduce((s, r) => s + r.value, 0);
  return {
    rows,
    cost,
    /** Average across the funds with a known ratio. */
    averageRatio: covered ? cost / covered : undefined,
    unknown: funds.filter((p) => p.profile?.expenseRatio === undefined).map((p) => p.symbol),
  };
}
