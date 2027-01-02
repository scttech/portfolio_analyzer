// Everything the views need for your holdings, fetched in one pass. Alpha Vantage
// allows only so many requests a day, so it takes what it can and the rest waits.
import { LimitError } from './alphaVantage';
import { loadApiKey, loadMassiveKey } from './apiKey';
import { dividendSteps, lookupDividends } from './dividendLookup';
import { DETAIL_TTL_HOURS } from './fundCompare';
import { isKnownFund } from './categories';
import { isStock } from './funds';
import { fetchHistory, needsHistory, stopHistory } from './historyJob';
import { lookupProfiles } from './lookThrough';
import { isFresh, loadCache, PRICE_TTL_HOURS, refresh, type MarketCache } from './market';
import { afterMassive, updateDetails } from './massive';
import { lookupEarnings, needsEarnings } from './payout';
import { MARKET } from './portfolioRisk';
import type { Portfolio } from './types';
import { markExhausted, recordRequest, usage } from './usage';
import { failureMessage, lookupSession, requestBudget, STORAGE_FULL } from './lookup';

export interface Item {
  symbol: string;
  stock: boolean;
  /** Every holding of it is known to pay nothing. */
  paysNothing: boolean;
  /** Some holding of it has no price at all. */
  unpriced: boolean;
  /** Neither you nor the built-in list has given it a category. */
  unclassified: boolean;
}

/** One line per symbol across portfolios: current ones first, then largest first. */
export function items(portfolios: Portfolio[]): Item[] {
  const bySymbol = new Map<string, Item & { current: boolean; value: number }>();
  for (const p of portfolios) {
    for (const h of p.holdings) {
      if (h.cash) continue;
      const seen = bySymbol.get(h.symbol);
      const item = {
        symbol: h.symbol,
        stock: isStock(h) || Boolean(seen?.stock),
        paysNothing: h.annualDividend === 0 && (seen?.paysNothing ?? true),
        unpriced: h.price === undefined || Boolean(seen?.unpriced),
        unclassified: (!h.category && !isKnownFund(h.symbol)) || Boolean(seen?.unclassified),
        current: p.kind === 'current' || Boolean(seen?.current),
        value: Math.max(h.shares * (h.price ?? 0), seen?.value ?? 0),
      };
      bySymbol.set(h.symbol, item);
    }
  }
  return [...bySymbol.values()]
    .sort((a, b) => Number(b.current) - Number(a.current) || b.value - a.value)
    .map(({ symbol, stock, paysNothing, unpriced, unclassified }) => ({ symbol, stock, paysNothing, unpriced, unclassified }));
}

const DETAILS_TTL_HOURS = 24 * 180;

/** The symbols still lacking each kind of data. */
export function needs(list: Item[], cache: MarketCache, now = new Date()) {
  const symbols = (test: (i: Item) => boolean) => list.filter(test).map((i) => i.symbol);
  return {
    // What a security is rarely changes, so once is enough for half a year.
    details: symbols((i) => i.unclassified && !cache[i.symbol]?.massiveMissing && !isFresh(cache[i.symbol]?.detailsFetchedAt, DETAILS_TTL_HOURS, now)),
    price: symbols((i) => !isFresh(cache[i.symbol]?.priceFetchedAt, PRICE_TTL_HOURS, now)),
    dividends: symbols((i) => dividendSteps(cache[i.symbol], now) > 0),
    profile: symbols((i) => !i.stock && !isFresh(cache[i.symbol]?.profileFetchedAt, DETAIL_TTL_HOURS, now)),
    earnings: symbols((i) => i.stock && !i.paysNothing && needsEarnings(cache[i.symbol], now)),
    // The risk figures are compared with the market, so it is fetched too.
    weeks: list.length
      ? [...new Set([MARKET, ...list.map((i) => i.symbol)])].filter((s) => needsHistory(cache[s], now))
      : [],
  };
}

export type Needs = ReturnType<typeof needs>;

/** Alpha Vantage requests left to make, as far as can be told before asking. */
export function alphaRequests(list: Item[], cache: MarketCache, now = new Date()) {
  // Symbols recently found to have no price will not be asked about.
  const skip = notFound();
  const n = needs(
    list.filter((i) => !skip[i.symbol]),
    cache,
    now,
  );
  const dividends = n.dividends.reduce((sum, s) => sum + dividendSteps(cache[s], now), 0);
  return n.price.length + dividends + n.profile.length + n.earnings.length;
}

/** The same, allowing for what Massive will cover first. */
export const alphaEstimate = (list: Item[], cache: MarketCache) =>
  alphaRequests(list, afterMassive(cache, list.map((i) => i.symbol)));

/** Whether a run would ask anything of the services you have keys for. */
export function canFetch(list: Item[], cache: MarketCache, keys: { alpha: boolean; massive: boolean }) {
  const n = needs(list, cache);
  const listed = (symbols: string[]) => symbols.some((s) => !cache[s]?.massiveMissing);
  if (keys.massive && (n.details.length > 0 || n.weeks.length > 0 || listed(n.price) || listed(n.dividends))) return true;
  return keys.alpha && alphaRequests(list, cache) > 0;
}

// Symbols with no price are left alone for a while, so they don't cost a request on every run.
const NOT_FOUND_KEY = 'portfolio-analyzer:not-found';
const NOT_FOUND_HOURS = 24 * 7;

function notFound(): Record<string, string> {
  try {
    const all = JSON.parse(localStorage.getItem(NOT_FOUND_KEY) ?? '{}') as Record<string, string>;
    return Object.fromEntries(Object.entries(all).filter(([, at]) => isFresh(at, NOT_FOUND_HOURS)));
  } catch {
    return {};
  }
}

function rememberNotFound(symbols: string[]) {
  try {
    const at = new Date().toISOString();
    localStorage.setItem(NOT_FOUND_KEY, JSON.stringify({ ...notFound(), ...Object.fromEntries(symbols.map((s) => [s, at])) }));
  } catch {
    /* they are just asked about again */
  }
}

export interface State {
  running: boolean;
  step: string;
  message: string;
  /** Counts answers, so the app knows to read the saved lookups again. */
  version: number;
}

let state: State = { running: false, step: '', message: '', version: 0 };
let stopped = false;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const bump = (patch: Partial<State> = {}) => set({ ...patch, version: state.version + 1 });

export const fetchState = () => state;
export function subscribeFetch(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

class Stopped extends Error {}

export function stopAll() {
  stopped = true;
  stopHistory();
  set({ step: 'Stopping after the current request…' });
}

async function fromAlphaVantage(list: Item[], key: string, session: ReturnType<typeof lookupSession>) {
  const unknown = Object.keys(notFound()).filter((s) => list.some((i) => i.symbol === s));
  const limits = () => ({
    ...requestBudget(),
    onRequest: () => {
      // Checked before counting, so a stop costs nothing.
      if (stopped) throw new Stopped();
      recordRequest();
    },
  });
  const pending = () => needs(list, session.cache);
  const usable = (symbols: string[]) => symbols.filter((s) => !unknown.includes(s));
  const prices = async (wanted: (i: Item) => boolean) => {
    const due = new Set(pending().price);
    const jobs = list
      .filter((i) => due.has(i.symbol) && wanted(i) && !unknown.includes(i.symbol))
      .map((i) => ({ symbol: i.symbol, needPrice: true, needDividends: false }));
    const missed = (await refresh(jobs, key, session.cache, session.keep, limits())).unknown;
    unknown.push(...missed);
    rememberNotFound(missed);
  };

  // Most useful first: figures the totals lack, then detail, then fresher prices.
  await prices((i) => i.unpriced);
  await lookupDividends(usable(pending().dividends), key, session.cache, session.keep, limits());
  await lookupProfiles(usable(pending().profile), key, session.cache, session.keep, limits());
  await lookupEarnings(usable(pending().earnings), key, session.cache, session.keep, limits());
  await prices((i) => !i.unpriced);
  return unknown;
}

/** Runs once at a time and carries on while you use other views. */
export async function fetchAll(list: Item[]) {
  if (state.running || !list.length) return;
  stopped = false;
  set({ running: true, step: 'Starting…', message: '' });
  const massive = loadMassiveKey().key;
  const { key } = loadApiKey();
  const notes: string[] = [];
  const session = lookupSession({
    onSaved: () => bump(),
    onAnswer: (symbol) => set({ step: `Alpha Vantage: ${symbol} answered, ${usage().remaining} requests left today.` }),
  });
  try {
    if (massive) {
      set({ step: 'Massive: latest prices and dividends…' });
      const before = needs(list, session.cache);
      await session.massive([...new Set([...before.price, ...before.dividends])]);
    }
    if (key && !stopped) {
      try {
        const unknown = await fromAlphaVantage(list, key, session);
        if (unknown.length) notes.push(`No price found for: ${unknown.join(', ')}.`);
      } catch (e) {
        if (e instanceof LimitError) markExhausted();
        else if (!(e instanceof Stopped)) throw e;
      }
      if (usage().remaining === 0 && alphaRequests(list, session.cache) > 0) {
        notes.push("Today's Alpha Vantage requests are used up. The rest can be fetched tomorrow.");
      }
    }
    if (massive && !stopped) await describe(list);
    if (massive && !stopped) {
      set({ step: 'Massive: two years of price history for the Risk view…' });
      await fetchHistory(needs(list, loadCache()).weeks);
    }
  } catch (e) {
    notes.push(failureMessage(e));
  }
  if (session.full) notes.push(STORAGE_FULL);
  bump({ running: false, step: '', message: notes.join(' ') || (stopped ? 'Stopped.' : 'Done.') });
}

/** Asks Massive what each unclassified symbol is, five a minute. */
async function describe(list: Item[]) {
  const wanted = needs(list, loadCache()).details;
  let done = 0;
  const step = () => set({ step: `Massive: what each symbol is, ${done} of ${wanted.length} (five a minute)…` });
  if (wanted.length) step();
  const saved = await updateDetails(
    wanted,
    () => {
      done++;
      step();
      bump();
    },
    () => stopped,
  );
  return saved;
}

/** Only the categories, for the view that shows them. */
export async function fetchCategories(list: Item[]) {
  if (state.running || !list.length) return;
  stopped = false;
  set({ running: true, step: 'Starting…', message: '' });
  let message = '';
  try {
    if (!(await describe(list))) message = STORAGE_FULL;
  } catch (e) {
    message = failureMessage(e);
  }
  bump({ running: false, step: '', message: message || (stopped ? 'Stopped.' : 'Done.') });
}

const AUTO_KEY = 'portfolio-analyzer:auto-fetch';

export function autoFetch() {
  try {
    return localStorage.getItem(AUTO_KEY) === 'yes';
  } catch {
    return false;
  }
}

export function setAutoFetch(on: boolean) {
  try {
    if (on) localStorage.setItem(AUTO_KEY, 'yes');
    else localStorage.removeItem(AUTO_KEY);
  } catch {
    /* it simply stays off */
  }
}
