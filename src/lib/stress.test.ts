import { describe, expect, it } from 'vitest';
import { holding } from '../test/render';
import type { MarketCache } from './market';
import { SCENARIOS, stress } from './stress';

const shock = { stockPrice: -0.5, bondPrice: -0.1, stockDividend: -0.2, cashRate: -0.5 };
const now = new Date('2026-12-25T00:00:00Z');

describe('stress test', () => {
  const list = [
    holding('KO', 10, 10, 1),
    holding('BND', 10, 10, 1),
    holding('SPAXX', 100, 1, 0.04, { cash: true }),
    holding('NEW', 1),
  ];

  it('moves stocks, bonds and cash each in their own way', () => {
    const result = stress(list, shock, false, {}, now);
    expect(result.rows.map((r) => [r.kind, r.valueAfter, r.incomeAfter])).toEqual([
      ['Stocks', 50, 8],
      ['Bonds', 90, 10],
      ['Cash', 100, 2],
      ['Stocks', 0, 0],
    ]);
    expect(result).toMatchObject({ value: 300, valueAfter: 240, income: 24, incomeAfter: 20, unpriced: ['NEW'], noDividend: 1 });
  });

  it('can assume holdings with warning signs stop paying', () => {
    const cache: MarketCache = {
      KO: {
        longHistory: true,
        adjusted: true,
        dividendsFetchedAt: now.toISOString(),
        payments: [2021, 2022, 2023, 2024, 2025, 2026].flatMap((y) =>
          ['03', '06', '09', '12'].map((m) => ({ exDate: `${y}-${m}-10`, amount: y >= 2025 ? 0.2 : 0.5 })),
        ),
      },
    };
    expect(stress(list, shock, true, cache, now).rows[0]).toMatchObject({ stopped: true, incomeAfter: 0 });
    expect(stress(list, shock, false, cache, now).rows[0].stopped).toBe(false);
  });

  it('offers scenarios within what the sliders can show', () => {
    for (const s of Object.values(SCENARIOS)) {
      expect(s.stockPrice).toBeGreaterThanOrEqual(-0.6);
      expect(s.cashRate).toBeGreaterThanOrEqual(-1);
    }
  });
});
