import { trailingAnnual, yearsBefore } from './alphaVantage';
import { paymentsOf, type MarketCache } from './market';
import type { Holding } from './types';

export interface Month {
  label: string;
  total: number;
  items: { symbol: string; amount: number }[];
}

/**
 * Expected payments for the next 12 months, assuming each holding pays in the
 * same months as over the past year.
 */
export function incomeCalendar(holdings: Holding[], cache: MarketCache, now = new Date()) {
  const months: Month[] = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    return { label: d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' }), total: 0, items: [] };
  });
  const unscheduled: { symbol: string; annual: number }[] = [];
  const add = (index: number, symbol: string, amount: number) => {
    const month = months[index];
    month.total += amount;
    const item = month.items.find((x) => x.symbol === symbol);
    if (item) item.amount += amount;
    else month.items.push({ symbol, amount });
  };

  const from = yearsBefore(now, 1);
  const to = now.toISOString().slice(0, 10);
  for (const h of holdings) {
    const annual = (h.annualDividend ?? 0) * h.shares;
    if (!(annual > 0)) continue;
    if (h.cash) {
      months.forEach((_, i) => add(i, h.symbol, annual / 12));
      continue;
    }
    const payments = paymentsOf(cache[h.symbol], now)?.filter((p) => p.exDate > from && p.exDate <= to) ?? [];
    const paid = trailingAnnual(payments, now);
    if (!paid) {
      unscheduled.push({ symbol: h.symbol, annual });
      continue;
    }
    for (const p of payments) {
      const calendarMonth = Number((p.payDate ?? p.exDate).slice(5, 7)) - 1;
      // Scaled so the year adds up to the figure shown on the holding.
      add((calendarMonth - now.getUTCMonth() + 12) % 12, h.symbol, (annual * p.amount) / paid);
    }
  }
  for (const m of months) m.items.sort((a, b) => b.amount - a.amount);
  return { months, unscheduled };
}
