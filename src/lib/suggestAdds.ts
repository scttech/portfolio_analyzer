// Chooses where money could go to reach a yield or a yearly dividend income, within
// limits on how much may sit in one holding, company or sector.
import { apiSymbol } from './alphaVantage';
import { paymentsOf, type MarketCache } from './market';
import { positions } from './lookThrough';
import { MIN_WEEKS, stats, weeklyReturns } from './risk';
import type { Holding } from './types';
import { lines, needed, totals } from './whatIf';

export const PREFERENCES = {
  yield: 'Least new money (highest yield first)',
  return: 'Best past return first',
  swing: 'Smallest past swings first',
} as const;
export type Preference = keyof typeof PREFERENCES;

export interface Rules {
  /** Yield to reach, as a fraction. Give this or income. */
  target?: number;
  /** Yearly dividends to reach, in dollars. */
  income?: number;
  prefer: Preference;
  /** Shares of the whole as fractions; unset for no limit. */
  maxHolding?: number;
  maxCompany?: number;
  maxSector?: number;
  /** Most new money to place; unset for as much as it takes. */
  budget?: number;
  /** Symbols to leave alone, such as those with dividend warnings. */
  skip?: Set<string>;
}

/** Fund data and company data name the same sectors differently. */
const SECTORS: Record<string, string> = {
  'INFORMATION TECHNOLOGY': 'Technology',
  TECHNOLOGY: 'Technology',
  FINANCIALS: 'Financials',
  'FINANCIAL SERVICES': 'Financials',
  FINANCE: 'Financials',
  'HEALTH CARE': 'Health care',
  HEALTHCARE: 'Health care',
  'LIFE SCIENCES': 'Health care',
  'CONSUMER DISCRETIONARY': 'Consumer discretionary',
  'CONSUMER CYCLICAL': 'Consumer discretionary',
  'CONSUMER STAPLES': 'Consumer staples',
  'CONSUMER DEFENSIVE': 'Consumer staples',
  'COMMUNICATION SERVICES': 'Communication',
  INDUSTRIALS: 'Industrials',
  ENERGY: 'Energy',
  UTILITIES: 'Utilities',
  MATERIALS: 'Materials',
  'BASIC MATERIALS': 'Materials',
  'REAL ESTATE': 'Real estate',
};
export const sectorName = (raw: string | undefined) => (raw ? SECTORS[raw.trim().toUpperCase()] : undefined);

/** Shares of one dollar put into a holding, by company or sector. */
type Parts = Map<string, number>;

const gather = (pairs: [string | undefined, number][]) => {
  const out: Parts = new Map();
  for (const [key, weight] of pairs) if (key) out.set(key, (out.get(key) ?? 0) + weight);
  return out;
};

/** A holding with no shares yet still has a make-up. */
const asHeld = (holdings: Holding[]) => holdings.map((h) => ({ ...h, shares: h.shares || 1e-9 }));

/** What is not saved yet and would make a suggestion more complete. */
export function missingData(holdings: Holding[], cache: MarketCache) {
  const { usable, left } = lines(holdings);
  const kinds = new Map(positions(asHeld(holdings), cache).positions.map((p) => [p.symbol, p.kind]));
  const symbols = usable.map((l) => l.symbol).filter((s) => kinds.get(s) !== 'cash');
  return {
    /** No price or dividend, so they cannot be added to at all. */
    figures: left,
    companies: symbols.filter((s) => kinds.get(s) === 'fund' && !cache[s]?.profile?.holdings.length),
    sectors: symbols.filter((s) =>
      kinds.get(s) === 'fund'
        ? !cache[s]?.profile?.sectors.some(([name]) => sectorName(name))
        : !sectorName(cache[s]?.earnings?.sector),
    ),
    history: symbols.filter((s) => (cache[s]?.weeks?.length ?? 0) <= MIN_WEEKS),
  };
}

/** What the choosing works from: each holding's make-up and the order to try them in. */
function prepare(holdings: Holding[], cache: MarketCache, rules: Rules, now: Date) {
  const { usable } = lines(holdings);
  const held = positions(asHeld(holdings), cache).positions;
  const info = new Map(
    held.map((p) => {
      let companies: Parts = new Map();
      let sectors: Parts = new Map();
      if (p.kind === 'stock') {
        companies = gather([[apiSymbol(p.symbol), 1]]);
        sectors = gather([[sectorName(cache[p.symbol]?.earnings?.sector), 1]]);
      } else if (p.kind === 'fund') {
        companies = gather((p.profile?.holdings ?? []).map(([s, w]) => [apiSymbol(s), w]));
        sectors = gather((p.profile?.sectors ?? []).map(([s, w]) => [sectorName(s), w]));
      }
      return [p.symbol, { value: p.value, kind: p.kind, companies, sectors }] as const;
    }),
  );

  const past = (symbol: string) => {
    const entry = cache[symbol];
    const returns = entry?.weeks && weeklyReturns(entry.weeks, paymentsOf(entry, now) ?? []);
    if (!returns || returns.size < MIN_WEEKS) return undefined;
    return stats([...returns.values()], [...returns.keys()]);
  };
  /** Higher goes first. Without history a holding goes last. */
  const score = new Map(
    usable.map((l) => {
      if (rules.prefer === 'yield') return [l.symbol, l.yield] as const;
      const s = past(l.symbol);
      if (!s) return [l.symbol, -Infinity] as const;
      return [l.symbol, rules.prefer === 'return' ? s.annual : -s.swing] as const;
    }),
  );
  // For a yield, only something above it can lift the whole; for income, anything paying helps.
  const candidates = usable
    .filter((l) => l.yield > (rules.target ?? 0) && !rules.skip?.has(l.symbol))
    .sort((a, b) => score.get(b.symbol)! - score.get(a.symbol)! || b.yield - a.yield);
  const noHistory = candidates.filter((l) => score.get(l.symbol) === -Infinity).map((l) => l.symbol);

  /** Whether a limit that was asked for cannot be checked for this holding. */
  const unchecked = (symbol: string) => {
    const x = info.get(symbol)!;
    return x.kind !== 'cash' && ((rules.maxCompany !== undefined && !x.companies.size) || (rules.maxSector !== undefined && !x.sectors.size));
  };
  return { usable, info, candidates, noHistory: rules.prefer === 'yield' ? [] : noHistory, unchecked };
}

/** Adds to what is held until the goal is met. Nothing is sold. */
export function suggestAdds(holdings: Holding[], cache: MarketCache, rules: Rules, now = new Date()) {
  const { usable, info, candidates, noHistory, unchecked } = prepare(holdings, cache, rules, now);

  /** What is held of each company or sector now. */
  const sum = (which: 'companies' | 'sectors') => {
    const out: Parts = new Map();
    for (const x of info.values()) {
      for (const [key, w] of x[which]) out.set(key, (out.get(key) ?? 0) + x.value * w);
    }
    return out;
  };
  const companies = sum('companies');
  const sectors = sum('sectors');

  const balance = new Map(usable.map((l) => [l.symbol, l.value]));
  const added = new Map<string, number>();
  const total = totals(usable);
  // Limits are measured against everything priced, not only what has a dividend.
  let whole = [...info.values()].reduce((s, x) => s + x.value, 0);
  let spent = 0;

  /** Dollars that can go in before a share passes its limit. */
  const room = (held: number, weight: number, limit: number) =>
    weight > limit ? Math.max(limit * whole - held, 0) / (weight - limit) : Infinity;
  const short = () => (rules.income ?? rules.target! * total.value) - total.income;
  const need = (lineYield: number) =>
    rules.income !== undefined ? short() / lineYield : (needed(total, lineYield, rules.target!) ?? 0);

  function limitsOn(symbol: string) {
    const x = info.get(symbol)!;
    const limits: [number, string][] = [[rules.budget === undefined ? Infinity : rules.budget - spent, 'the money available']];
    if (rules.maxHolding !== undefined) {
      limits.push([room(balance.get(symbol)!, 1, rules.maxHolding), 'the limit on one holding']);
    }
    if (rules.maxCompany !== undefined && x.kind !== 'cash') {
      for (const [c, w] of x.companies) limits.push([room(companies.get(c)!, w, rules.maxCompany), `the limit on one company (${c})`]);
    }
    if (rules.maxSector !== undefined) {
      for (const [s, w] of x.sectors) limits.push([room(sectors.get(s)!, w, rules.maxSector), `the limit on one sector (${s})`]);
    }
    return limits.reduce((a, b) => (b[0] < a[0] ? b : a));
  }

  let blocked: string[] = [];
  // A little at a time, always to the first with room, so that a later choice gets only
  // what it takes to make more room for the ones ahead of it.
  for (let step = 0; step < 5000 && short() > 0.005; step++) {
    const stopped = new Set<string>();
    let choice: { l: (typeof candidates)[number]; most: number } | undefined;
    for (const l of candidates) {
      const [most, why] = limitsOn(l.symbol);
      if (most >= 1 || most >= need(l.yield)) {
        choice = { l, most };
        break;
      }
      stopped.add(why);
    }
    if (!choice) {
      blocked = [...stopped];
      break;
    }
    const { l } = choice;
    const wanted = Math.min(need(l.yield), Math.max(whole * 0.01, 10));
    // Round down to whole cents so a limit is never passed; round a met need up.
    const amount = wanted <= choice.most ? Math.ceil(wanted * 100) / 100 : Math.floor(choice.most * 100 + 1e-6) / 100;

    const x = info.get(l.symbol)!;
    balance.set(l.symbol, balance.get(l.symbol)! + amount);
    added.set(l.symbol, (added.get(l.symbol) ?? 0) + amount);
    for (const [c, w] of x.companies) companies.set(c, companies.get(c)! + amount * w);
    for (const [s, w] of x.sectors) sectors.set(s, sectors.get(s)! + amount * w);
    total.value += amount;
    total.income += amount * l.yield;
    total.yield = total.income / total.value;
    whole += amount;
    spent += amount;
  }

  const yields = new Map(usable.map((l) => [l.symbol, l.yield]));
  return {
    adds: [...added]
      .map(([symbol, amount]) => {
        const after = balance.get(symbol)!;
        return { symbol, amount, balance: after, share: after / whole, income: after * yields.get(symbol)! };
      })
      .sort((a, b) => b.amount - a.amount),
    spent,
    yield: total.yield,
    income: total.income,
    reached: short() <= 0.005,
    candidates: candidates.length,
    /** What stopped it short. */
    blocked,
    unchecked: [...added.keys()].filter(unchecked),
    noHistory,
  };
}

/**
 * Splits money from the start, as if everything could be moved, and works out how
 * much it takes to pay the yearly income asked for.
 */
export function allocate(holdings: Holding[], cache: MarketCache, rules: Rules & { income: number }, now = new Date()) {
  const { usable, info, candidates, noHistory, unchecked } = prepare(holdings, cache, { ...rules, target: undefined }, now);
  const companies: Parts = new Map();
  const sectors: Parts = new Map();
  const picks: { symbol: string; share: number; yield: number }[] = [];
  const blocked = new Set<string>();
  let left = 1;

  for (const l of candidates) {
    if (left < 1e-9) break;
    const x = info.get(l.symbol)!;
    const limits: [number, string][] = [[left, '']];
    if (rules.maxHolding !== undefined) limits.push([rules.maxHolding, 'the limit on one holding']);
    if (rules.maxCompany !== undefined && x.kind !== 'cash') {
      for (const [c, w] of x.companies) limits.push([(rules.maxCompany - (companies.get(c) ?? 0)) / w, `the limit on one company (${c})`]);
    }
    if (rules.maxSector !== undefined) {
      for (const [s, w] of x.sectors) limits.push([(rules.maxSector - (sectors.get(s) ?? 0)) / w, `the limit on one sector (${s})`]);
    }
    const [most, why] = limits.reduce((a, b) => (b[0] < a[0] ? b : a));
    if (why) blocked.add(why);
    if (most < 1e-6) continue;
    picks.push({ symbol: l.symbol, share: most, yield: l.yield });
    for (const [c, w] of x.companies) companies.set(c, (companies.get(c) ?? 0) + most * w);
    for (const [s, w] of x.sectors) sectors.set(s, (sectors.get(s) ?? 0) + most * w);
    left -= most;
  }

  const placed = 1 - left;
  const yieldPct = placed > 0 ? picks.reduce((s, p) => s + p.share * p.yield, 0) / placed : 0;
  /** Only when the limits let all of it be placed is there an answer. */
  const complete = left < 1e-6 && yieldPct > 0;
  const total = complete ? rules.income / yieldPct : 0;
  return {
    complete,
    placed,
    total,
    have: [...info.values()].reduce((s, x) => s + x.value, 0),
    yield: yieldPct,
    rows: complete
      ? picks.map((p) => ({ symbol: p.symbol, share: p.share, balance: p.share * total, income: p.share * total * p.yield }))
      : [],
    /** Held now and left out of the split. */
    dropped: complete ? usable.filter((l) => l.value > 0 && !picks.some((p) => p.symbol === l.symbol)).map((l) => l.symbol) : [],
    blocked: complete ? [] : [...blocked],
    unchecked: picks.map((p) => p.symbol).filter(unchecked),
    noHistory,
  };
}
