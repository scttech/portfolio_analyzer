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
  it('reports dividend safety signals and what could not be judged', () => {
    const paying = (amount: (year: number) => number, more = {}) => ({
      longHistory: true,
      adjusted: true,
      dividendsFetchedAt: now.toISOString(),
      payments: [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].flatMap((y) =>
        ['03', '06', '09', '12'].map((m) => ({ exDate: `${y}-${m}-10`, amount: amount(y) })),
      ),
      ...more,
    });
    const cache: MarketCache = {
      SCHD: paying(() => 0.5),
      VYM: paying((y) => (y >= 2025 ? 0.25 : 0.5)),
      AAPL: paying(() => 0.5, { earnings: { eps: 2.5, dividend: 2 } }),
      MSFT: paying(() => 0.5),
    };
    const check = (...symbols: string[]) =>
      overview(symbols.map((s) => h(s)), {}, cache, now).checks.find((c) => c.title === 'Dividend safety')!;

    expect(check('SCHD')).toMatchObject({ status: 'ok', detail: 'No warning signs found.' });
    expect(check('VYM', 'AAPL', 'SCHD')).toMatchObject({ status: 'attention', detail: 'Warning signs: VYM. Worth a look: AAPL.' });
    expect(check('MSFT')).toMatchObject({ status: 'unknown', detail: expect.stringContaining('Payout ratios not fetched for 1 stock.') });
    expect(check('SCHD', 'NEW').detail).toContain('Only 1 of 2 holdings');
  });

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
      'Dividend safety': 'unknown',
      'Income concentration': 'ok',
      Sectors: 'unknown',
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

  it('flags the same fund pairs as What you own', () => {
    const cache: MarketCache = {
      VTI: { profile: profile(0.0003, [['AAPL', 0.5, 'APPLE']]) },
      VOO: { profile: profile(0.0003, [['AAPL', 0.5, 'APPLE']]) },
    };
    const found = overview([h('VTI'), h('VOO')], {}, cache, now).checks.find((c) => c.title === 'Duplicate funds');
    expect(found).toMatchObject({ status: 'attention', detail: 'Largely the same: VTI and VOO (50%).' });
    const stricter = overview([h('VTI'), h('VOO')], { overlapLimit: 60 }, cache, now).checks;
    expect(stricter.find((c) => c.title === 'Duplicate funds')?.status).toBe('ok');
  });

  it('reports drift from the suggested mix', () => {
    const answers = { goal: 'income', horizon: 'long', risk: 'medium' } as const;
    const mix = overview([h('VTI')], answers, {}, now).checks.find((c) => c.title === 'Target mix')!;
    expect(mix.status).toBe('attention');
    expect(mix.detail).toContain('US stocks');
  });
});

describe('income concentration check', () => {
  const stock = (symbol: string, dividend?: number) => ({ id: symbol, symbol, shares: 1, price: 10, annualDividend: dividend, stock: true });
  const find = (holdings: Parameters<typeof overview>[0]) =>
    overview(holdings, {}, {}).checks.find((c) => c.title === 'Income concentration');

  it('warns when one stock provides much of the income', () => {
    const check = find([stock('BIG', 3), stock('SMALL', 1), { ...stock('FUND', 6), stock: false }]);
    expect(check).toMatchObject({ status: 'attention', tab: 'sources' });
    // BIG is 30% and SMALL 10%; the fund's 60% does not count.
    expect(check!.detail).toBe('Much of your dividend income rests on one stock: BIG (30%).');
  });

  it('is content with spread income, unsure with gaps, and silent without income', () => {
    const spread = ['A', 'B', 'C', 'D', 'E', 'F'].map((s) => stock(s, 1));
    expect(find(spread)).toMatchObject({ status: 'ok' });
    expect(find([...spread, stock('G')])).toMatchObject({ status: 'unknown', detail: expect.stringContaining('1 holding has no') });
    expect(find([stock('Z', 0)])).toBeUndefined();
  });
});
