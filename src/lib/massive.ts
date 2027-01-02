// Massive (formerly Polygon.io). Its free plan allows 5 requests a minute, but one
// request covers every symbol's close, and dividends can be asked for in batches.
import { ApiError, historyStart, type History, type Payment } from './alphaVantage';
import { loadMassiveKey } from './apiKey';
import { loadCache, mergeCaches, saveCache, type MarketCache, type MarketEntry } from './market';

const BASE = 'https://api.massive.com';
const BATCH = 25;
const PER_MINUTE = 5;

/** Massive writes share classes with a dot: BRK-B -> BRK.B. */
export const massiveSymbol = (symbol: string) => symbol.replace(/[-/]([A-Z])$/, '.$1');

interface Response {
  status: number;
  json: Record<string, unknown>;
}
export type Get = (url: string) => Promise<Response>;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let sent: number[] = [];

export function massiveClient(apiKey: string): Get {
  return async (url) => {
    for (let attempt = 0; ; attempt++) {
      sent = sent.filter((t) => Date.now() - t < 60_000);
      if (sent.length >= PER_MINUTE) await pause(sent[0] + 60_500 - Date.now());
      sent.push(Date.now());
      const full = new URL(url, BASE);
      full.searchParams.set('apiKey', apiKey);
      let response: globalThis.Response;
      try {
        response = await fetch(full);
      } catch {
        throw new ApiError('Could not reach Massive. Check your connection.');
      }
      // Another tab may have used up this minute.
      if (response.status === 429 && attempt === 0) {
        await pause(60_500);
        continue;
      }
      return { status: response.status, json: await response.json().catch(() => ({})) };
    }
  };
}

function check({ status, json }: Response) {
  if (status === 200) return json;
  if (status === 401) throw new ApiError('Massive did not accept the key.');
  throw new ApiError(`Massive returned HTTP ${status}.`);
}

/** Closing prices for the whole market on the latest day the free plan will give. */
export async function latestCloses(get: Get, now = new Date()) {
  for (let back = 0; back < 10; back++) {
    const date = new Date(now.getTime() - back * 86_400_000);
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    const day = date.toISOString().slice(0, 10);
    const response = await get(`/v2/aggs/grouped/locale/us/market/stocks/${day}?adjusted=true`);
    // The current day is refused until it is over.
    if (response.status === 403 && response.json.status === 'NOT_AUTHORIZED') continue;
    const rows = check(response).results as { T: string; c: number }[] | undefined;
    if (rows?.length) return { day, closes: new Map(rows.map((r) => [r.T, r.c])) };
  }
  throw new ApiError('Massive has no recent closing prices for this key.');
}

/** Split-adjusted weekly closes for the two years the free plan covers. */
export async function weeklyCloses(get: Get, symbol: string, now = new Date()): Promise<History> {
  const day = (back: number) => new Date(now.getTime() - back * 86_400_000).toISOString().slice(0, 10);
  const json = check(await get(`/v2/aggs/ticker/${massiveSymbol(symbol)}/range/1/week/${day(729)}/${day(0)}?adjusted=true&limit=5000`));
  const bars = (json.results as { t: number; c: number }[] | undefined) ?? [];
  return bars.map(({ t, c }) => {
    // Bars start around midnight at the exchange; date each by its Sunday.
    const start = new Date(t);
    start.setUTCDate(start.getUTCDate() - start.getUTCDay());
    return [start.toISOString().slice(0, 10), c];
  });
}

interface Row {
  ticker: string;
  ex_dividend_date: string;
  pay_date?: string;
  cash_amount: number;
  split_adjusted_cash_amount?: number;
  distribution_type?: string;
}

async function dividendRows(get: Get, symbols: string[], now: Date) {
  const rows: Row[] = [];
  for (let i = 0; i < symbols.length; i += BATCH) {
    const params = new URLSearchParams({
      'ticker.any_of': symbols.slice(i, i + BATCH).join(','),
      'ex_dividend_date.gte': historyStart(now),
      sort: 'ex_dividend_date.asc',
      limit: '5000',
    });
    let url: string | undefined = `/stocks/v1/dividends?${params}`;
    while (url) {
      const json: Record<string, unknown> = check(await get(url));
      rows.push(...((json.results as Row[] | undefined) ?? []));
      url = json.next_url as string | undefined;
    }
  }
  return rows;
}

/**
 * Updates prices and dividends for every symbol Massive lists. The rest, mutual
 * funds mostly, are marked so they can be looked up elsewhere.
 */
export async function massiveRefresh(
  symbols: string[],
  cache: MarketCache,
  onUpdate: (cache: MarketCache) => void,
  get: Get,
  now = new Date(),
) {
  const wanted = [...new Set(symbols)];
  const at = now.toISOString();
  let current = cache;
  const store = (symbol: string, patch: MarketEntry) => {
    current = { ...current, [symbol]: { ...current[symbol], ...patch } };
  };

  const { day, closes } = await latestCloses(get, now);
  const listed = wanted.filter((s) => closes.has(massiveSymbol(s)));
  for (const s of wanted) {
    const price = closes.get(massiveSymbol(s));
    store(s, price ? { price, priceAsOf: day, priceFetchedAt: at, massiveMissing: false } : { massiveMissing: true });
  }
  onUpdate(current);
  if (!listed.length) return;

  const rows = await dividendRows(get, listed.map(massiveSymbol), now);
  // The documented free history is shorter than what has been served. If that
  // changes, leave room for the longer history to come from Alpha Vantage.
  const longAgo = `${now.getUTCFullYear() - 3}-01-01`;
  const longHistory = rows.some((r) => r.ex_dividend_date < longAgo);
  for (const s of listed) {
    const payments = rows
      .filter((r) => r.ticker === massiveSymbol(s) && r.cash_amount > 0)
      .map((r): Payment => ({
        exDate: r.ex_dividend_date,
        payDate: r.pay_date,
        amount: r.split_adjusted_cash_amount ?? r.cash_amount,
        ...(r.distribution_type === 'special' && { special: true }),
      }));
    store(s, { payments, dividendsFetchedAt: at, longHistory, adjusted: true });
  }
  onUpdate(current);
}

/** Null when Massive has nothing for the symbol, as for most mutual funds. */
export async function tickerDetails(get: Get, symbol: string) {
  const response = await get(`/v3/reference/tickers/${massiveSymbol(symbol)}`);
  if (response.status === 404) return null;
  const r = check(response).results as { type?: string; name?: string; sic_code?: string } | undefined;
  return r ? { type: r.type, name: r.name, sic: r.sic_code } : null;
}

/** One request a symbol, saved as it goes; false if the browser could not. */
export async function updateDetails(
  symbols: string[],
  onUpdate: (cache: MarketCache, symbol: string) => void,
  stopped: () => boolean,
) {
  const { key } = loadMassiveKey();
  if (!key) return true;
  const get = massiveClient(key);
  let saved = true;
  for (const symbol of symbols) {
    if (stopped()) break;
    const details = await tickerDetails(get, symbol);
    const merged = mergeCaches(loadCache(), { [symbol]: { details, detailsFetchedAt: new Date().toISOString() } });
    saved = saveCache(merged) && saved;
    onUpdate(merged, symbol);
  }
  return saved;
}

/** Does nothing without a key. Saves as it goes; false if the browser could not. */
export async function updateFromMassive(symbols: string[], onUpdate: (cache: MarketCache) => void) {
  const { key } = loadMassiveKey();
  if (!key || !symbols.length) return true;
  let saved = true;
  await massiveRefresh(
    symbols,
    loadCache(),
    (next) => {
      const merged = mergeCaches(loadCache(), next);
      saved = saveCache(merged) && saved;
      onUpdate(merged);
    },
    massiveClient(key),
  );
  return saved;
}

/**
 * The cache as it should look once Massive has run, for estimating how many
 * Alpha Vantage requests will still be needed.
 */
export function afterMassive(cache: MarketCache, symbols: string[], now = new Date()): MarketCache {
  if (!loadMassiveKey().key) return cache;
  const at = now.toISOString();
  const out = { ...cache };
  for (const s of symbols) {
    if (out[s]?.massiveMissing) continue;
    out[s] = { ...out[s], price: out[s]?.price ?? 1, priceFetchedAt: at, payments: [], dividendsFetchedAt: at, longHistory: true, adjusted: true };
  }
  return out;
}
