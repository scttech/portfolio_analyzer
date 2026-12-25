import { describe, expect, it } from 'vitest';
import { lines, needed, sliderRange, totals } from './whatIf';

describe('yield what-if', () => {
  it('leaves out holdings without a price or dividend', () => {
    const { usable, left } = lines([
      { id: '1', symbol: 'A', shares: 10, price: 50, annualDividend: 2 },
      { id: '2', symbol: 'B', shares: 1, price: 10 },
      { id: '3', symbol: 'C', shares: 1, annualDividend: 1 },
    ]);
    expect(usable).toEqual([{ symbol: 'A', value: 500, price: 50, yield: 0.04 }]);
    expect(left).toEqual(['B', 'C']);
  });

  it('finds the amount that reaches the target', () => {
    const total = totals([{ value: 1000, yield: 0.01 }, { value: 1000, yield: 0.05 }]);
    expect(total.yield).toBeCloseTo(0.03);
    const add = needed(total, 0.05, 0.04)!;
    expect(add).toBeCloseTo(2000);
    expect(totals([{ value: 2000, yield: 0.03 }, { value: add, yield: 0.05 }]).yield).toBeCloseTo(0.04);
  });

  it('gives a slider room to grow', () => {
    expect(sliderRange(3000, 5800, 3000)).toEqual({ max: 10000, step: 20 });
    expect(sliderRange(9000, 10000, 9000).max).toBe(20000);
    expect(sliderRange(0, 0, 0).max).toBe(1000);
    // A typed figure past the usual end stretches it without changing the steps.
    expect(sliderRange(3000, 5800, 45000)).toEqual({ max: 50000, step: 20 });
  });

  it('says when nothing is needed or nothing would work', () => {
    const total = { value: 1000, income: 30 };
    expect(needed(total, 0.05, 0.03)).toBe(0);
    expect(needed(total, 0.04, 0.04)).toBeUndefined();
  });
});
