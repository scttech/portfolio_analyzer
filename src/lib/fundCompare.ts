import { historyStart, readDividends, readHistory, readProfile, readQuote, readSplits, trailingAnnual, type FundProfile, type History } from './alphaVantage';
import { needsSplits } from './dividendGrowth';
import { DIVIDEND_TTL_HOURS, isFresh, paymentsOf, PRICE_TTL_HOURS, requester, type MarketCache, type MarketEntry } from './market';

export const DETAIL_TTL_HOURS = 24 * 30;

type Step = 'GLOBAL_QUOTE' | 'DIVIDENDS' | 'SPLITS' | 'ETF_PROFILE' | 'TIME_SERIES_MONTHLY_ADJUSTED';

/** The requests still needed to show one fund. */
export function fundSteps(entry: MarketEntry | undefined, now = new Date()): Step[] {
  const steps: Step[] = [];
  if (!isFresh(entry?.priceFetchedAt, PRICE_TTL_HOURS, now)) steps.push('GLOBAL_QUOTE');
  if (!entry?.longHistory || !isFresh(entry.dividendsFetchedAt, DIVIDEND_TTL_HOURS, now)) steps.push('DIVIDENDS');
  // Known only once the payments are in.
  if (needsSplits(entry, now)) steps.push('SPLITS');
  if (!isFresh(entry?.profileFetchedAt, DETAIL_TTL_HOURS, now)) steps.push('ETF_PROFILE');
  if (!isFresh(entry?.historyFetchedAt, DETAIL_TTL_HOURS, now)) steps.push('TIME_SERIES_MONTHLY_ADJUSTED');
  return steps;
}

/** Fetches what is missing, reporting after each answer so nothing paid for is lost. */
export async function lookupFunds(
  symbols: string[],
  apiKey: string,
  cache: MarketCache,
  onUpdate: (cache: MarketCache, symbol: string) => void,
  options: Parameters<typeof requester>[1] = {},
) {
  const { call, spent } = requester(apiKey, options);
  const unknown: string[] = [];
  let current = cache;

  for (const symbol of symbols) {
    const done = new Set<Step>();
    for (;;) {
      // Asked again each time, since the dividends can show that splits are needed too.
      const step = fundSteps(current[symbol]).find((s) => !done.has(s));
      if (!step) break;
      done.add(step);
      if (spent()) return { unknown };
      const json = await call(step, symbol);
      const now = new Date();
      const at = now.toISOString();
      let patch: MarketEntry;
      if (step === 'GLOBAL_QUOTE') {
        const quote = readQuote(json);
        if (!quote) {
          unknown.push(symbol); // don't spend three more requests on a typo
          break;
        }
        patch = { price: quote.price, priceAsOf: quote.asOf, priceFetchedAt: at };
      } else if (step === 'DIVIDENDS') {
        const from = historyStart(now);
        patch = { payments: readDividends(json).filter((p) => p.exDate >= from), dividendsFetchedAt: at, longHistory: true, adjusted: undefined };
      } else if (step === 'SPLITS') {
        patch = { splits: readSplits(json), splitsFetchedAt: at };
      } else if (step === 'ETF_PROFILE') {
        patch = { profile: readProfile(json) ?? null, profileFetchedAt: at };
      } else {
        // Eleven years is enough for a ten-year return.
        patch = { history: readHistory(json).slice(-133), historyFetchedAt: at };
      }
      current = { ...current, [symbol]: { ...current[symbol], ...patch } };
      onUpdate(current, symbol);
    }
  }
  return { unknown };
}

/** Yearly total return over the last so many years, as a fraction. */
export function annualized(history: History | undefined, years: number) {
  const months = years * 12;
  if (!history || history.length <= months) return undefined;
  const end = history[history.length - 1][1];
  const start = history[history.length - 1 - months][1];
  return (end / start) ** (1 / years) - 1;
}

export interface GrowthPoint {
  month: string;
  a: number;
  b: number;
}

/** Both funds from the same starting amount, over the months they share (up to ten years). */
export function growth(a: History, b: History, amount = 10_000): GrowthPoint[] {
  const other = new Map(b.map(([date, close]) => [date.slice(0, 7), close]));
  const shared = a
    .flatMap(([date, close]) => {
      const month = date.slice(0, 7);
      const match = other.get(month);
      return match === undefined ? [] : [{ month, a: close, b: match }];
    })
    .slice(-121);
  const first = shared[0];
  return shared.map((p) => ({ month: p.month, a: (amount * p.a) / first.a, b: (amount * p.b) / first.b }));
}

/** Largest fall from an earlier high, as a fraction, using month-end values. */
export function worstDrop(values: number[]) {
  let high = 0;
  let worst = 0;
  for (const v of values) {
    high = Math.max(high, v);
    worst = Math.min(worst, v / high - 1);
  }
  return worst;
}

/** The share of money invested the same way in both funds. */
export function overlap(a: FundProfile, b: FundProfile) {
  const total = (rows: FundProfile['holdings']) => {
    const map = new Map<string, number>();
    for (const [symbol, weight] of rows) map.set(symbol, (map.get(symbol) ?? 0) + weight);
    return map;
  };
  const wa = total(a.holdings);
  const wb = total(b.holdings);
  const shared = [...wa]
    .flatMap(([symbol, weight]) => {
      const match = wb.get(symbol);
      return match === undefined ? [] : [{ symbol, a: weight, b: match }];
    })
    .sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b));
  return { weight: shared.reduce((s, x) => s + Math.min(x.a, x.b), 0), shared };
}

export function summary(entry: MarketEntry | undefined, now = new Date()) {
  const price = entry?.price;
  const dividend = entry?.payments?.length ? trailingAnnual(paymentsOf(entry, now)!, now) : undefined;
  return {
    price,
    dividend,
    yield: price && dividend !== undefined ? dividend / price : undefined,
  };
}
