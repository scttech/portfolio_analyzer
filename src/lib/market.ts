import {
  LimitError,
  readDividends,
  readQuote,
  request,
  trailingAnnual,
  yearsBefore,
  type Payment,
} from './alphaVantage';
import type { Holding, Portfolio } from './types';

export interface MarketEntry {
  price?: number;
  priceAsOf?: string;
  priceFetchedAt?: string;
  /** Payments from the last two years. */
  payments?: Payment[];
  dividendsFetchedAt?: string;
}
export type MarketCache = Record<string, MarketEntry>;

const CACHE_KEY = 'portfolio-analyzer:market';
export const PRICE_TTL_HOURS = 24 * 7;
export const DIVIDEND_TTL_HOURS = 24 * 30;

export function loadCache(): MarketCache {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as MarketCache) : {};
  } catch {
    return {}; // only a cache, so it can be fetched again
  }
}

export function saveCache(cache: MarketCache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* values are still applied to the holdings */
  }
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

export function applyMarket(h: Holding, entry: MarketEntry | undefined, now = new Date()): Holding {
  if (!entry || h.cash) return h;
  const next = { ...h };
  const newer = !h.priceAsOf || (entry.priceAsOf ?? '') >= h.priceAsOf;
  if (!h.priceManual && entry.price !== undefined && (h.price === undefined || newer)) {
    next.price = entry.price;
    next.priceAsOf = entry.priceAsOf;
  }
  // No payments at all usually means no data, so keep a figure we already have.
  const noData = entry.payments?.length === 0 && (h.annualDividend ?? 0) > 0;
  if (!h.dividendManual && entry.payments && !noData) {
    next.annualDividend = trailingAnnual(entry.payments, now);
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
 * Runs the jobs one request at a time, calling onUpdate after each answer so
 * nothing paid for out of the daily limit is lost.
 */
export async function refresh(
  jobs: Job[],
  apiKey: string,
  cache: MarketCache,
  onUpdate: (cache: MarketCache, symbol: string) => void,
  { send = request as Request, gapMs = 1500, maxRequests = Infinity, onRequest = () => {} } = {},
) {
  let used = 0;
  const spent = () => used >= maxRequests;
  const unknown: string[] = [];
  let current = cache;
  let first = true;

  async function call(fn: Parameters<Request>[0], symbol: string) {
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
      const from = yearsBefore(now, 2);
      const payments = readDividends(await call('DIVIDENDS', job.symbol)).filter((p) => p.exDate > from);
      store(job.symbol, { payments, dividendsFetchedAt: now.toISOString() });
    }
  }
  return { unknown };
}
