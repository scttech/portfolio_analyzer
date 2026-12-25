// Reasons to look harder at a dividend, listed one by one rather than boiled
// down to a score. They come from past payments and prices, not company finances.
import { percent } from '../format';
import { trailingAnnual } from './alphaVantage';
import { dividendRecord } from './dividendGrowth';
import { paymentsOf, type MarketEntry } from './market';
import { isPropertyTrust, payout } from './payout';

export const SIGNAL_LIMITS = {
  highYield: 0.08,
  /** Fall from the past year's high. */
  priceFall: 0.2,
  /** Yearly change over five years. */
  shrinking: -0.02,
  /** Share of earnings paid out: worth a look above the first, a warning above the second. */
  highPayout: 0.75,
  overPayout: 1,
};

export type Level = 'warning' | 'watch' | 'ok' | 'unknown';
export interface Safety {
  level: Level;
  /** Worst first; empty when nothing stands out. */
  concerns: string[];
  strengths: string[];
  yield?: number;
}

const whole = (n: number) => percent(n, 0);

/** How far the latest weekly close sits below the highest of the past year, if recent enough to say. */
function fallFromHigh(entry: MarketEntry, now: Date) {
  const weeks = entry.weeks ?? [];
  const last = weeks[weeks.length - 1];
  if (!last || now.getTime() - Date.parse(last[0]) > 45 * 86_400_000) return undefined;
  const high = Math.max(...weeks.slice(-53).map(([, close]) => close));
  return 1 - last[1] / high;
}

/** Undefined without history, or for something that has never paid. */
export function safety(entry: MarketEntry | undefined, price: number | undefined, now = new Date()): Safety | undefined {
  const record = dividendRecord(entry, now);
  if (!record || (!record.soFar.count && !record.years.some((y) => y.total > 0))) return undefined;

  const warnings: string[] = [];
  const concerns: string[] = [];
  const strengths: string[] = [];
  const last = record.years[record.years.length - 1];
  if (record.recentFall === -1) warnings.push('Payments appear to have stopped.');
  else if (record.recentFall !== undefined) warnings.push(`The latest payments are ${whole(-record.recentFall)} lower than a year earlier.`);
  if (last?.cut) warnings.push(`Paid ${whole(-last.change!)} less in ${last.year} than the year before.`);

  const earlier = record.cuts.filter((year) => year !== (last?.cut ? last.year : undefined));
  if (earlier.length) concerns.push(`Cut before, in ${earlier.join(', ')}.`);

  const paidOut = payout(entry!.earnings);
  if (paidOut && !isPropertyTrust(entry!.earnings)) {
    if (paidOut.kind === 'loss') warnings.push('Paying a dividend while losing money over the past year.');
    else if (paidOut.ratio > SIGNAL_LIMITS.overPayout) warnings.push(`Pays out ${whole(paidOut.ratio)} of earnings, more than it made.`);
    else if (paidOut.ratio > SIGNAL_LIMITS.highPayout) concerns.push(`Pays out ${whole(paidOut.ratio)} of earnings, leaving little room.`);
    else strengths.push(`Pays out ${whole(paidOut.ratio)} of earnings.`);
  }

  const current = price ?? entry!.price;
  const paid = trailingAnnual(paymentsOf(entry, now)!, now);
  const rate = current && paid !== undefined ? paid / current : undefined;
  if (rate !== undefined && rate >= SIGNAL_LIMITS.highYield) {
    concerns.push(`Yields ${(rate * 100).toFixed(1)}%. Payouts that high are often hard to keep up.`);
  }
  const fall = fallFromHigh(entry!, now);
  if (fall !== undefined && fall >= SIGNAL_LIMITS.priceFall) {
    concerns.push(`The price is ${whole(fall)} below its high of the past year, which lifts the yield.`);
  }
  const five = record.growth[5];
  if (five !== undefined && five < SIGNAL_LIMITS.shrinking) {
    concerns.push('Pays less per share than it did five years earlier.');
  }

  if (record.years.length >= 3 && !record.cuts.length) strengths.push(`No cuts in ${record.years.length} years.`);
  let raises = 0;
  for (let i = record.years.length - 1; i >= 0 && (record.years[i].change ?? 0) > 0; i--) raises++;
  if (raises >= 3) strengths.push(`Paid more each year for ${raises} years.`);

  const level: Level = warnings.length ? 'warning' : concerns.length ? 'watch' : record.years.length < 3 ? 'unknown' : 'ok';
  return { level, concerns: [...warnings, ...concerns], strengths, yield: rate };
}
