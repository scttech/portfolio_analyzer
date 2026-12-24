import { describe, expect, it } from 'vitest';
import { blendedYield, capitalFor, currentMix, deposit, GOALS, HORIZONS, RISKS, suggest, type Mix, type Profile } from './allocation';
import { CATEGORY_KEYS, categoryOf } from './categories';
import { applyMarket } from './market';

const zero = () => Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0])) as Mix;

describe('suggest', () => {
  it('needs goal, time frame and risk', () => {
    expect(suggest({ goal: 'income' })).toBeUndefined();
  });
  it('always totals 100 with no negatives', () => {
    for (const goal of Object.keys(GOALS))
      for (const horizon of Object.keys(HORIZONS))
        for (const risk of Object.keys(RISKS)) {
          const { mix } = suggest({ goal, horizon, risk } as Profile)!;
          expect(CATEGORY_KEYS.reduce((s, k) => s + mix[k], 0)).toBe(100);
          expect(Math.min(...Object.values(mix))).toBeGreaterThanOrEqual(0);
        }
  });
  it('favors dividend funds for income and cash for short horizons', () => {
    expect(suggest({ goal: 'income', horizon: 'veryLong', risk: 'medium' })!.mix.dividend).toBe(40);
    expect(suggest({ goal: 'balanced', horizon: 'short', risk: 'low' })!.mix.cash).toBe(45);
  });
});

describe('portfolio against plan', () => {
  it('classifies known funds and leaves others unassigned', () => {
    const c = currentMix([
      { id: '1', symbol: 'SCHD', shares: 10, price: 10 },
      { id: '2', symbol: 'ZZZ', shares: 1, price: 50 },
      { id: '3', symbol: 'VTI', shares: 1 },
    ]);
    expect(c).toMatchObject({ total: 100, unassigned: 50, unpriced: 1 });
    expect(categoryOf({ symbol: 'ZZZ', category: 'us' })).toBe('us');
  });
  it('sends new money only to what is below target', () => {
    const split = deposit(100, { ...zero(), us: 900 }, { ...zero(), us: 50, bonds: 50 });
    expect(split.bonds).toBe(100);
    expect(split.us).toBe(0);
  });
  it('works out the capital for an income goal', () => {
    expect(capitalFor(1000, 4)).toBe(300000);
    expect(blendedYield({ ...zero(), us: 50, bonds: 50 }, { ...zero(), us: 2, bonds: 4 })).toBe(3);
  });
  it('sizes a planned holding once its price is known', () => {
    const h = applyMarket({ id: '1', symbol: 'VTI', shares: 0, targetAmount: 1000 }, { price: 250, priceAsOf: '2026-12-23' });
    expect(h.shares).toBe(4);
  });
});
