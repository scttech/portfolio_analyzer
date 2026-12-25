import { describe, expect, it } from 'vitest';
import { incomeSignals } from './incomeSignals';
import type { MarketCache } from './market';
import type { Holding } from './types';

const now = new Date('2026-12-25T00:00:00Z');
const h = (symbol: string, more: Partial<Holding> = {}): Holding => ({ id: symbol, symbol, shares: 100, price: 100, annualDividend: 2, ...more });
const paying = (amount: (year: number) => number) => ({
  longHistory: true,
  adjusted: true,
  dividendsFetchedAt: now.toISOString(),
  payments: [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].flatMap((y) =>
    ['03', '06', '09', '12'].map((m) => ({ exDate: `${y}-${m}-10`, amount: amount(y) })),
  ),
});

describe('incomeSignals', () => {
  it('splits income by signal, counting what has no history as unchecked and skipping cash', () => {
    const cache: MarketCache = { GOOD: paying(() => 0.5), CUT: paying((y) => (y >= 2025 ? 0.25 : 0.5)) };
    const holdings = [h('GOOD'), h('CUT'), h('NEW'), h('SPAXX', { cash: true })];
    expect(incomeSignals(holdings, cache, now)).toEqual({ warning: 200, watch: 0, ok: 200, unchecked: 200 });
  });
});
