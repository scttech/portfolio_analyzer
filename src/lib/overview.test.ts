import { describe, expect, it } from 'vitest';
import type { Profile } from './allocation';
import type { FundProfile } from './alphaVantage';
import type { MarketCache } from './market';
import { overview } from './overview';
import type { Holding } from './types';

const now = new Date('2026-12-25T00:00:00Z');
const h = (symbol: string, more: Partial<Holding> = {}): Holding => ({ id: symbol, symbol, shares: 10, price: 100, annualDividend: 2, ...more });
const profile = (expenseRatio: number, holdings: FundProfile['holdings']): FundProfile => ({ expenseRatio, sectors: [], holdings });
const status = (checks: { title: string; status: string }[]) => Object.fromEntries(checks.map((c) => [c.title, c.status]));

describe('overview', () => {
  it('judges swings against the market, more strictly when you are cautious', () => {
    const weeks = (size: number) => {
      let close = 100;
      return Array.from({ length: 61 }, (_, i): [string, number] => {
        if (i) close *= 1 + (i % 2 ? size : -size);
        return [new Date(Date.UTC(2025, 0, 5 + i * 7)).toISOString().slice(0, 10), close];
      });
    };
    const cache: MarketCache = { VTI: { weeks: weeks(0.02) }, AAA: { weeks: weeks(0.016) }, BBB: { weeks: weeks(0.04) } };
    const risk = (holdings: Holding[], profile: Profile = {}) =>
      overview(holdings, profile, cache, now).checks.find((c) => c.title === 'Overall risk')!;

    expect(risk([h('AAA')])).toMatchObject({ status: 'ok' });
    expect(risk([h('AAA')], { risk: 'low' })).toMatchObject({ status: 'attention', detail: expect.stringContaining('sell') });
    expect(risk([h('BBB')])).toMatchObject({ status: 'attention' });
    expect(risk([h('AAA'), h('NEW')])).toMatchObject({ status: 'unknown', detail: expect.stringContaining('50%') });
  });

  it('measures drift against your own target when chosen', () => {
    const holdings = [h('VTI'), h('BND')];
    const mix = (target: Profile['target']) =>
      overview(holdings, { targetSource: 'own', target }, {}, now).checks.find((c) => c.title === 'Target mix')!;
    expect(mix({ us: 50, bonds: 50 })).toMatchObject({ status: 'ok', detail: expect.stringContaining('own target') });
    expect(mix({ us: 80, bonds: 20 })).toMatchObject({ status: 'attention' });
    expect(mix({ us: 80 })).toMatchObject({ status: 'unknown', detail: expect.stringContaining('80%') });
  });

  it('does not call unchecked data fine', () => {
    const { checks, fees } = overview([h('VTI'), h('SCHD')], {}, {}, now);
    expect(status(checks)).toEqual({
      'Dividend cuts': 'unknown',
      'Target mix': 'unknown',
      'Overall risk': 'unknown',
      'One company': 'unknown',
      'Duplicate funds': 'unknown',
      'Fund fees': 'unknown',
    });
    expect(fees).toBeUndefined();
  });

  it('raises what needs attention first', () => {
    const cache: MarketCache = {
      VTI: { profile: profile(0.0003, [['AAPL', 0.3, 'APPLE']]) },
      QQQ: { profile: profile(0.0075, [['AAPL', 0.7, 'APPLE']]) },
      VOO: { profile: profile(0.0003, [['AAPL', 0.3, 'APPLE']]) },
    };
    const { checks } = overview([h('VTI'), h('QQQ'), h('VOO', { annualDividend: undefined })], {}, cache, now);
    expect(status(checks)).toMatchObject({
      'Missing figures': 'attention',
      'One company': 'attention',
      'Fund fees': 'attention',
      // AAPL at 30% in common is below the overlap limit.
      'Duplicate funds': 'ok',
    });
    expect(checks[0].status).toBe('attention');
    expect(checks.at(-1)!.status).toBe('ok');
  });

  it('reports drift from the suggested mix', () => {
    const answers = { goal: 'income', horizon: 'long', risk: 'medium' } as const;
    const mix = overview([h('VTI')], answers, {}, now).checks.find((c) => c.title === 'Target mix')!;
    expect(mix.status).toBe('attention');
    expect(mix.detail).toContain('US stocks');
  });
});
