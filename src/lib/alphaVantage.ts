export interface Payment {
  exDate: string;
  payDate?: string;
  amount: number;
  /** One-time, where the source says so. */
  special?: boolean;
}

export interface Split {
  date: string;
  /** New shares for each old one: 2 for a 2-for-1 split. */
  factor: number;
}

export interface Quote {
  price: number;
  /** Trading day the price is from. */
  asOf: string;
}

/** The service refused because of its daily or per-second limit. */
export class LimitError extends Error {}
export class ApiError extends Error {}

type Json = Record<string, unknown>;

/** Alpha Vantage uses a hyphen for share classes: BRK.B -> BRK-B. */
export const apiSymbol = (symbol: string) => symbol.replace(/[./]([A-Z])$/, '-$1');

/** The service reports problems as a message in a successful response. */
export function checkResponse(json: Json, apiKey: string): Json {
  const raw = json['Information'] ?? json['Note'] ?? json['Error Message'];
  if (typeof raw !== 'string') return json;
  // Its messages can quote the key back; never show it.
  const message = apiKey ? raw.split(apiKey).join('(your key)') : raw;
  if (/rate limit|requests per day|per second|call frequency|sparingly/i.test(message)) {
    throw new LimitError(message);
  }
  throw new ApiError(message);
}

export function readQuote(json: Json): Quote | undefined {
  const q = json['Global Quote'] as Record<string, string> | undefined;
  const price = Number(q?.['05. price']);
  const asOf = q?.['07. latest trading day'];
  return price > 0 && asOf ? { price, asOf } : undefined;
}

export function readDividends(json: Json): Payment[] {
  const data = json['data'];
  if (!Array.isArray(data)) throw new ApiError('Unexpected dividend response.');
  return data.flatMap((d: Record<string, string>) => {
    const amount = Number(d.amount);
    if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d.ex_dividend_date)) return [];
    const payDate = /^\d{4}-\d{2}-\d{2}$/.test(d.payment_date) ? d.payment_date : undefined;
    return [{ exDate: d.ex_dividend_date, payDate, amount }];
  });
}

export const MAX_FUND_HOLDINGS = 1500;

export interface FundProfile {
  /** Fractions, so 0.0018 is 0.18%. */
  expenseRatio?: number;
  netAssets?: number;
  inception?: string;
  sectors: [name: string, weight: number][];
  /** Largest first. Cash, futures and other lines without a symbol are left out. */
  holdings: [symbol: string, weight: number, name: string][];
}

/** Undefined when the service has no fund data, as for a single company. */
export function readProfile(json: Json): FundProfile | undefined {
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, string>[]) : []);
  const figure = (v: unknown) => {
    const n = typeof v === 'string' && v !== '' ? Number(v) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const sectors = list(json.sectors).flatMap((s): FundProfile['sectors'] => {
    const weight = figure(s.weight);
    return s.sector && weight !== undefined ? [[s.sector, weight]] : [];
  });
  const holdings = list(json.holdings)
    .flatMap((h): FundProfile['holdings'] => {
      const weight = figure(h.weight);
      return h.symbol && h.symbol !== 'n/a' && weight ? [[h.symbol, weight, h.description ?? '']] : [];
    })
    .sort((a, b) => b[1] - a[1])
    // Very broad funds list thousands; the smallest would fill up browser storage.
    .slice(0, MAX_FUND_HOLDINGS);
  const expenseRatio = figure(json.net_expense_ratio);
  if (expenseRatio === undefined && !sectors.length && !holdings.length) return undefined;
  const inception = typeof json.inception_date === 'string' ? json.inception_date : undefined;
  return { expenseRatio, netAssets: figure(json.net_assets), inception, sectors, holdings };
}

/** Month-end closes adjusted for splits and dividends, oldest first. */
export type History = [date: string, close: number][];

export function readHistory(json: Json): History {
  const series = json['Monthly Adjusted Time Series'];
  if (typeof series !== 'object' || series === null) return [];
  return Object.entries(series as Record<string, Record<string, string>>)
    .flatMap(([date, row]): History => {
      const close = Number(row['5. adjusted close']);
      return close > 0 ? [[date, close]] : [];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function readSplits(json: Json): Split[] {
  const data = json['data'];
  if (!Array.isArray(data)) throw new ApiError('Unexpected split response.');
  return data.flatMap((d: Record<string, string>) => {
    const factor = Number(d.split_factor);
    return factor > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.effective_date) ? [{ date: d.effective_date, factor }] : [];
  });
}

/** Dividends are reported per share as it was then; this restates them per share today. */
export function splitAdjust(payments: Payment[], splits: Split[] = [], now = new Date()): Payment[] {
  const today = isoDay(now);
  return payments.map((p) => {
    const factor = splits.reduce((f, s) => (s.date > p.exDate && s.date <= today ? f * s.factor : f), 1);
    return factor === 1 ? p : { ...p, amount: p.amount / factor };
  });
}

/** Payments are kept from the start of the year this many years back. */
export const historyStart = (now = new Date()) => `${now.getUTCFullYear() - 12}-01-01`;

export function yearsBefore(now: Date, years: number) {
  const d = new Date(now);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return isoDay(d);
}

/** Sum of dividends with an ex-date in the past 12 months. */
export function trailingAnnual(payments: Payment[], now = new Date()) {
  const from = yearsBefore(now, 1);
  const to = isoDay(now);
  const sum = payments.filter((p) => p.exDate > from && p.exDate <= to).reduce((s, p) => s + p.amount, 0);
  return Number(sum.toFixed(6));
}

/** Past-year figures per share for one company. */
export interface Earnings {
  /** Negative for a loss. */
  eps?: number;
  dividend?: number;
  sector?: string;
  country?: string;
}

/** Undefined when the service has no company data, as for a fund. */
export function readOverview(json: Json): Earnings | undefined {
  if (!json.Symbol) return undefined;
  // Missing figures arrive as "None" or "-".
  const figure = (v: unknown) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  const words = (v: unknown) => (typeof v === 'string' && v !== 'None' ? v : undefined);
  const country = words(json.Country);
  return {
    eps: figure(json.DilutedEPSTTM) ?? figure(json.EPS),
    dividend: figure(json.DividendPerShare),
    sector: words(json.Sector),
    ...(country && { country }),
  };
}

export type ApiFunction =
  | 'GLOBAL_QUOTE'
  | 'DIVIDENDS'
  | 'SPLITS'
  | 'ETF_PROFILE'
  | 'TIME_SERIES_MONTHLY_ADJUSTED'
  | 'OVERVIEW';

export async function request(fn: ApiFunction, symbol: string, apiKey: string): Promise<Json> {
  const params = new URLSearchParams({ function: fn, symbol: apiSymbol(symbol), apikey: apiKey });
  let response: Response;
  try {
    response = await fetch(`https://www.alphavantage.co/query?${params}`);
  } catch {
    throw new ApiError('Could not reach Alpha Vantage. Check your connection.');
  }
  if (!response.ok) throw new ApiError(`Alpha Vantage returned HTTP ${response.status}.`);
  return checkResponse(await response.json(), apiKey);
}
