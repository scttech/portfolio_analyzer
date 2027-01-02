import {
  LimitError,
  readDividends,
  readQuote,
  historyStart,
  request,
  splitAdjust,
  trailingAnnual,
  type ApiFunction,
  type Earnings,
  type FundProfile,
  type History,
  type Payment,
  type Split,
} from './alphaVantage';
import { classify, type Details } from './classify';
import type { Holding, Portfolio } from './types';

export interface MarketEntry {
  price?: number;
  priceAsOf?: string;
  priceFetchedAt?: string;
  /** As reported; see adjusted. */
  payments?: Payment[];
  dividendsFetchedAt?: string;
  /** Unset for lookups saved when only two years were kept. */
  longHistory?: boolean;
  splits?: Split[];
  splitsFetchedAt?: string;
  /** The payments already allow for splits. */
  adjusted?: boolean;
  /** Massive does not list the symbol. */
  massiveMissing?: boolean;
  /** Null when the service has no fund data for the symbol. */
  profile?: FundProfile | null;
  profileFetchedAt?: string;
  history?: History;
  historyFetchedAt?: string;
  /** Weekly closes for about two years, dated by the Sunday that starts the week. */
  weeks?: History;
  weeksFetchedAt?: string;
  /** Null when the service has no company data for the symbol. */
  earnings?: Earnings | null;
  earningsFetchedAt?: string;
  /** Null when Massive does not describe the symbol. */
  details?: Details | null;
  detailsFetchedAt?: string;
}
export type MarketCache = Record<string, MarketEntry>;

const CACHE_KEY = 'portfolio-analyzer:market';
export const PRICE_TTL_HOURS = 24 * 7;
export const DIVIDEND_TTL_HOURS = 24 * 30;

// Reading is frequent and the text is large, so it is only parsed again once it changes.
let parsed: { text: string; cache: MarketCache } | undefined;

/** The result is shared between callers: build a new object rather than changing it. */
export function loadCache(): MarketCache {
  try {
    const text = localStorage.getItem(CACHE_KEY) ?? '{}';
    if (parsed?.text !== text) {
      const v: unknown = JSON.parse(text);
      parsed = { text, cache: v && typeof v === 'object' ? (v as MarketCache) : {} };
    }
    return parsed.cache;
  } catch {
    return {}; // only a cache, so it can be fetched again
  }
}

/** False when the browser refuses, usually because its storage is full. */
export function saveCache(cache: MarketCache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    return true;
  } catch {
    return false; // values are still applied to the holdings
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** Reads the lookup history from a backup file, dropping anything damaged. Older backups have none. */
export function readBackupCache(backup: string): MarketCache {
  const raw: unknown = JSON.parse(backup);
  if (!isObject(raw) || !isObject(raw.market)) return {};
  const cache: MarketCache = {};
  for (const [symbol, e] of Object.entries(raw.market)) {
    if (!isObject(e)) continue;
    const entry: MarketEntry = {};
    if (typeof e.price === 'number' && e.price > 0) {
      Object.assign(entry, { price: e.price, priceAsOf: text(e.priceAsOf), priceFetchedAt: text(e.priceFetchedAt) });
    }
    if (Array.isArray(e.payments)) {
      entry.payments = e.payments.filter(
        (p): p is Payment => isObject(p) && typeof p.exDate === 'string' && typeof p.amount === 'number',
      );
      entry.dividendsFetchedAt = text(e.dividendsFetchedAt);
      if (e.longHistory === true) entry.longHistory = true;
      if (e.adjusted === true) entry.adjusted = true;
    }
    if (Array.isArray(e.splits)) {
      entry.splits = e.splits.filter(
        (s): s is Split => isObject(s) && typeof s.date === 'string' && typeof s.factor === 'number' && s.factor > 0,
      );
      entry.splitsFetchedAt = text(e.splitsFetchedAt);
    }
    if (typeof e.massiveMissing === 'boolean') entry.massiveMissing = e.massiveMissing;
    if (e.profile === null || (isObject(e.profile) && Array.isArray(e.profile.sectors) && Array.isArray(e.profile.holdings))) {
      const p = e.profile as FundProfile | null;
      const pairs = <T extends unknown[]>(rows: T[]) =>
        rows.filter((r) => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'number');
      entry.profile = p && {
        expenseRatio: typeof p.expenseRatio === 'number' ? p.expenseRatio : undefined,
        netAssets: typeof p.netAssets === 'number' ? p.netAssets : undefined,
        inception: text(p.inception),
        sectors: pairs(p.sectors),
        holdings: pairs(p.holdings),
      };
      entry.profileFetchedAt = text(e.profileFetchedAt);
    }
    if (Array.isArray(e.history)) {
      entry.history = (e.history as unknown[]).filter(
        (r): r is History[number] => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'number' && r[1] > 0,
      );
      entry.historyFetchedAt = text(e.historyFetchedAt);
    }
    if (Array.isArray(e.weeks)) {
      entry.weeks = (e.weeks as unknown[]).filter(
        (r): r is History[number] => Array.isArray(r) && typeof r[0] === 'string' && !Number.isNaN(Date.parse(r[0])) && typeof r[1] === 'number' && r[1] > 0,
      );
      entry.weeksFetchedAt = text(e.weeksFetchedAt);
    }
    if (e.earnings === null || isObject(e.earnings)) {
      const figure = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
      entry.earnings = e.earnings && {
        eps: figure(e.earnings.eps),
        dividend: figure(e.earnings.dividend),
        sector: text(e.earnings.sector),
        ...(typeof e.earnings.country === 'string' && { country: e.earnings.country }),
      };
      entry.earningsFetchedAt = text(e.earningsFetchedAt);
    }
    if (e.details === null || isObject(e.details)) {
      entry.details = e.details && { type: text(e.details.type), name: text(e.details.name), sic: text(e.details.sic) };
      entry.detailsFetchedAt = text(e.detailsFetchedAt);
    }
    cache[symbol] = entry;
  }
  return cache;
}

/** Each kind of lookup: when it was fetched, and everything that came with it. */
const LOOKUPS: [at: keyof MarketEntry, fields: (keyof MarketEntry)[]][] = [
  ['priceFetchedAt', ['price', 'priceAsOf']],
  ['dividendsFetchedAt', ['payments', 'longHistory', 'adjusted']],
  ['splitsFetchedAt', ['splits']],
  ['profileFetchedAt', ['profile']],
  ['historyFetchedAt', ['history']],
  ['weeksFetchedAt', ['weeks']],
  ['earningsFetchedAt', ['earnings']],
  ['detailsFetchedAt', ['details']],
];

/** Keeps whichever of each kind of lookup was fetched most recently. */
export function mergeCaches(a: MarketCache, b: MarketCache): MarketCache {
  const out = { ...a };
  for (const [symbol, next] of Object.entries(b)) {
    const merged: MarketEntry = { ...out[symbol] };
    for (const [at, fields] of LOOKUPS) {
      if (String(next[at] ?? '') > String(merged[at] ?? '')) {
        Object.assign(merged, Object.fromEntries([at, ...fields].map((f) => [f, next[f]])));
      }
    }
    if (next.massiveMissing !== undefined) merged.massiveMissing = next.massiveMissing;
    out[symbol] = merged;
  }
  return out;
}

export const isFresh = (at: string | undefined, hours: number, now = new Date()) =>
  at !== undefined && now.getTime() - Date.parse(at) < hours * 3_600_000;

export interface Job {
  symbol: string;
  needPrice: boolean;
  needDividends: boolean;
}

/**
 * What has to be requested, most useful first. Dividends and missing values come
 * before refreshing prices the holding already has (from an import, say).
 */
export function plan(holdings: Holding[], cache: MarketCache, now = new Date()): Job[] {
  const first: (Job & { rank: number; age: number })[] = [];
  const later: (Job & { age: number })[] = [];
  const time = (at: string | undefined) => (at ? Date.parse(at) : 0);

  for (const h of holdings) {
    if (h.cash) continue; // nothing to look up
    const c = cache[h.symbol];
    const priceUpdated = Math.max(time(c?.priceFetchedAt), time(h.priceAsOf));
    const stalePrice = !h.priceManual && now.getTime() - priceUpdated >= PRICE_TTL_HOURS * 3_600_000;
    const needDividends = !h.dividendManual && !isFresh(c?.dividendsFetchedAt, DIVIDEND_TTL_HOURS, now);
    // A broker figure is good enough to wait; the lookup still adds payment dates.
    const brokerOnly = !c?.dividendsFetchedAt && isFresh(h.dividendAsOf, DIVIDEND_TTL_HOURS, now);
    // A missing price is fetched with the dividends; it also proves the symbol exists.
    const needPrice = h.price === undefined && !h.priceManual && !isFresh(c?.priceFetchedAt, PRICE_TTL_HOURS, now);

    if (needPrice || needDividends) {
      const missing = needPrice || h.annualDividend === undefined;
      first.push({ symbol: h.symbol, needPrice, needDividends, rank: missing ? 0 : brokerOnly ? 2 : 1, age: time(c?.dividendsFetchedAt) });
    }
    if (stalePrice && h.price !== undefined) {
      later.push({ symbol: h.symbol, needPrice: true, needDividends: false, age: priceUpdated });
    }
  }
  first.sort((a, b) => a.rank - b.rank || a.age - b.age);
  later.sort((a, b) => a.age - b.age);
  return [...first, ...later].map(({ symbol, needPrice, needDividends }) => ({ symbol, needPrice, needDividends }));
}

export const countRequests = (jobs: Job[]) =>
  jobs.reduce((n, j) => n + Number(j.needPrice) + Number(j.needDividends), 0);

/** Planned holdings get their share count once there is a price. */
export function sizeToTarget(h: Holding): Holding {
  return h.targetAmount !== undefined && h.price ? { ...h, shares: Number((h.targetAmount / h.price).toFixed(3)) } : h;
}

/** Regular payments, restated per share as of today. One-time payments are left out. */
export const paymentsOf = (entry: MarketEntry | undefined, now = new Date()) => {
  const regular = entry?.payments?.filter((p) => !p.special);
  return regular && (entry!.adjusted ? regular : splitAdjust(regular, entry!.splits, now));
};

export function applyMarket(h: Holding, entry: MarketEntry | undefined, now = new Date()): Holding {
  if (!entry || h.cash) return h;
  const next = { ...h };
  const found = classify(entry);
  if (found.category) next.found = found.category;
  if (found.stock !== undefined) next.foundStock = found.stock;
  const newer = !h.priceAsOf || (entry.priceAsOf ?? '') >= h.priceAsOf;
  if (!h.priceManual && entry.price !== undefined && (h.price === undefined || newer)) {
    next.price = entry.price;
    next.priceAsOf = entry.priceAsOf;
  }
  // No payments at all usually means no data, so keep a figure we already have.
  const noData = entry.payments?.length === 0 && (h.annualDividend ?? 0) > 0;
  if (!h.dividendManual && entry.payments && !noData) {
    next.annualDividend = trailingAnnual(paymentsOf(entry, now)!, now);
    next.dividendAsOf = entry.dividendsFetchedAt?.slice(0, 10);
  }
  return sizeToTarget(next);
}

export function applyToPortfolios(portfolios: Portfolio[], cache: MarketCache): Portfolio[] {
  return portfolios.map((p) => ({ ...p, holdings: p.holdings.map((h) => applyMarket(h, cache[h.symbol])) }));
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Request = typeof request;

/**
 * Sends requests one at a time, spaced out, counting each against the limit and
 * retrying once if refused.
 */
export function requester(
  apiKey: string,
  { send = request as Request, gapMs = 1500, maxRequests = Infinity, onRequest = () => {} } = {},
) {
  let used = 0;
  let first = true;
  const spent = () => used >= maxRequests;

  async function call(fn: ApiFunction, symbol: string) {
    if (!first) await pause(gapMs);
    first = false;
    const attempt = () => {
      used++;
      onRequest();
      return send(fn, symbol, apiKey);
    };
    try {
      return await attempt();
    } catch (e) {
      if (!(e instanceof LimitError) || spent()) throw e;
      await pause(gapMs * 2); // might only be the per-second limit
      return attempt();
    }
  }
  return { call, spent };
}

/**
 * Runs the jobs one request at a time, calling onUpdate after each answer so
 * nothing paid for out of the daily limit is lost.
 */
export async function refresh(
  jobs: Job[],
  apiKey: string,
  cache: MarketCache,
  onUpdate: (cache: MarketCache, symbol: string) => void,
  options: Parameters<typeof requester>[1] = {},
) {
  const { call, spent } = requester(apiKey, options);
  const unknown: string[] = [];
  let current = cache;

  const store = (symbol: string, patch: MarketEntry) => {
    current = { ...current, [symbol]: { ...current[symbol], ...patch } };
    onUpdate(current, symbol);
  };

  for (const job of jobs) {
    if (spent()) break;
    if (job.needPrice) {
      const quote = readQuote(await call('GLOBAL_QUOTE', job.symbol));
      if (!quote) {
        // An unknown symbol would otherwise look like a stock paying no dividend.
        unknown.push(job.symbol);
        continue;
      }
      store(job.symbol, { price: quote.price, priceAsOf: quote.asOf, priceFetchedAt: new Date().toISOString() });
    }
    if (job.needDividends && !spent()) {
      const now = new Date();
      const from = historyStart(now);
      const payments = readDividends(await call('DIVIDENDS', job.symbol)).filter((p) => p.exDate >= from);
      store(job.symbol, { payments, dividendsFetchedAt: now.toISOString(), longHistory: true, adjusted: undefined });
    }
  }
  return { unknown };
}
