import type { Payment } from './alphaVantage';
import { DIVIDEND_TTL_HOURS, isFresh, paymentsOf, type MarketEntry } from './market';

/** Smaller falls than this are treated as noise. */
const CUT = 0.05;

const ordered = (payments: Payment[], now: Date) =>
  payments.filter((p) => p.exDate <= now.toISOString().slice(0, 10)).sort((a, b) => a.exDate.localeCompare(b.exDate));

/**
 * A split shows up as a sharp jump between payments, so splits are only asked
 * for when there is one.
 */
export function needsSplits(entry: MarketEntry | undefined, now = new Date()) {
  if (!entry?.longHistory || !entry.payments || entry.adjusted || isFresh(entry.splitsFetchedAt, DIVIDEND_TTL_HOURS, now)) return false;
  const paid = ordered(entry.payments.filter((p) => !p.special), now);
  return paid.some((p, i) => i > 0 && (p.amount < paid[i - 1].amount * 0.85 || p.amount > paid[i - 1].amount * 1.18));
}

export interface YearTotal {
  year: number;
  total: number;
  count: number;
  /** Change from the year before, as a fraction. */
  change?: number;
  cut?: boolean;
}

export interface DividendRecord {
  /** Complete calendar years, oldest first. */
  years: YearTotal[];
  soFar: YearTotal;
  /** Yearly growth over the last 1, 3, 5 and 10 complete years, as a fraction. */
  growth: Partial<Record<1 | 3 | 5 | 10, number>>;
  cuts: number[];
  /** Nothing this year or in any complete year, and nothing lately. */
  never: boolean;
  /** Change in the latest payments against a year earlier, when that is a fall. */
  recentFall?: number;
}

/** Recent payments against those a year earlier; monthly payers are averaged over three. */
function recentFall(paid: Payment[], now: Date) {
  const day = 86_400_000;
  const time = (p: Payment) => Date.parse(p.exDate);
  const lastYear = paid.filter((p) => now.getTime() - time(p) < 365 * day);
  const last = paid[paid.length - 1];
  if (last) {
    // Well overdue by its own usual timing means the payments have stopped.
    const perYear = paid.filter((p) => time(last) - time(p) < 350 * day).length;
    const silent = (now.getTime() - time(last)) / day;
    if (silent > (1.5 * 365) / perYear + 30 && silent < 730) return -1;
  }
  const n = lastYear.length >= 10 ? 3 : 1;
  if (paid.length <= n || !lastYear.length) return undefined;
  const latest = paid.slice(-n);
  const target = time(latest[n - 1]) - 365 * day;
  let match = -1;
  paid.forEach((p, i) => {
    if (Math.abs(time(p) - target) <= 45 * day && (match < 0 || Math.abs(time(p) - target) < Math.abs(time(paid[match]) - target))) {
      match = i;
    }
  });
  if (match < n - 1) return undefined;
  const sum = (rows: Payment[]) => rows.reduce((s, p) => s + p.amount, 0);
  const change = sum(latest) / sum(paid.slice(match - n + 1, match + 1)) - 1;
  return change < -CUT ? change : undefined;
}

/** Undefined until the full history (and any splits it calls for) has been fetched. */
export function dividendRecord(entry: MarketEntry | undefined, now = new Date()): DividendRecord | undefined {
  if (!entry?.longHistory || needsSplits(entry, now)) return undefined;
  const paid = ordered(paymentsOf(entry, now)!, now);
  const current = now.getUTCFullYear();
  const of = (year: number): YearTotal => {
    const rows = paid.filter((p) => p.exDate.startsWith(`${year}-`));
    return { year, total: rows.reduce((s, p) => s + p.amount, 0), count: rows.length };
  };
  // The first year in the data is usually a partial one, so it is left out.
  const first = paid.length ? Number(paid[0].exDate.slice(0, 4)) + 1 : current;
  const years = Array.from({ length: Math.max(current - first, 0) }, (_, i) => of(first + i)).slice(-11);

  const counts = years.map((y) => y.count);
  const usual = [...counts].sort((a, b) => counts.filter((c) => c === b).length - counts.filter((c) => c === a).length)[0];
  years.forEach((y, i) => {
    const before = years[i - 1];
    if (!before || !(before.total > 0)) return;
    y.change = y.total / before.total - 1;
    // A payment date moving across New Year leaves one year short and its neighbor long.
    const moved =
      y.count > 0 &&
      y.count < usual &&
      y.total / y.count >= (before.total / before.count) * (1 - CUT) &&
      (before.count > usual || (years[i + 1]?.count ?? 0) > usual);
    const afterExtra = before.count > usual && y.total / y.count >= (before.total / before.count) * (1 - CUT);
    y.cut = y.change < -CUT && !moved && !afterExtra;
  });

  const growth: DividendRecord['growth'] = {};
  for (const n of [1, 3, 5, 10] as const) {
    const end = years[years.length - 1];
    const start = years[years.length - 1 - n];
    if (end && start && start.total > 0) growth[n] = (end.total / start.total) ** (1 / n) - 1;
  }
  const soFar = of(current);
  // A history that began last year has no complete year yet, and early in January nothing this year.
  const lately = paid.some((p) => now.getTime() - Date.parse(p.exDate) < 400 * 86_400_000);
  return {
    years,
    soFar,
    never: !soFar.count && !years.some((y) => y.total > 0) && !lately,
    growth,
    cuts: years.filter((y) => y.cut).map((y) => y.year),
    recentFall: recentFall(paid, now),
  };
}

export type Verdict = 'falling' | 'cut' | 'steady' | 'short' | 'none';

export function verdict(r: DividendRecord): Verdict {
  if (r.never) return 'none';
  const last = r.years[r.years.length - 1];
  if (r.recentFall !== undefined || last?.cut) return 'falling';
  if (r.cuts.length) return 'cut';
  return r.years.length < 3 ? 'short' : 'steady';
}

export function describeCuts(r: DividendRecord | undefined) {
  if (!r) return '—';
  if (r.cuts.length) return `In ${r.cuts.join(', ')}`;
  return r.years.length > 1 ? `None since ${r.years[1].year}` : 'Too little history';
}
