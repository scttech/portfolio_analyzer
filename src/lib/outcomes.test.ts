import { describe, expect, it } from 'vitest';
import { simulate } from './outcomes';
import { project, SCENARIOS } from './projection';

const input = { value: 10_000, yieldPct: 3, monthly: 100, years: 10, reinvest: true };
const middle = SCENARIOS[1];
const past = Array.from({ length: 104 }, (_, i) => (i % 3 ? 0.02 : -0.03));

describe('simulate', () => {
  it('matches the plain projection when nothing swings', () => {
    const { bands } = simulate(input, middle, 0, past, { runs: 5 });
    const plain = project(input, middle)[10];
    for (const v of Object.values(bands[9].value)) expect(v).toBeCloseTo(plain.value);
    expect(bands[9].income.middle).toBeCloseTo(plain.income);
  });

  it('spreads around it, wider with bigger swings, the same every time', () => {
    const run = (swing: number) => simulate(input, middle, swing, past);
    const calm = run(8).bands[9].value;
    const rough = run(20).bands[9].value;
    expect(rough.high - rough.low).toBeGreaterThan(calm.high - calm.low);
    expect(rough.low).toBeLessThan(rough.middle);
    expect(rough.middle / project(input, middle)[10].value).toBeGreaterThan(0.85);
    expect(rough.middle / project(input, middle)[10].value).toBeLessThan(1.15);
    expect(run(20)).toEqual(run(20));
  });

  it('takes only the spread from the past, not its growth', () => {
    const boom = past.map((r) => r + 0.01);
    const flat = { name: 'Flat', priceGrowth: 0, dividendGrowth: 0 };
    const { bands } = simulate({ ...input, yieldPct: 0, monthly: 0 }, flat, 15, boom);
    expect(bands[9].value.middle).toBeGreaterThan(8_500);
    expect(bands[9].value.middle).toBeLessThan(11_500);
  });

  it('counts runs that fall behind and that reach an income goal', () => {
    const none = simulate(input, middle, 15, undefined, { goal: 1 });
    expect(none.reached).toBe(1);
    expect(none.behind).toBeGreaterThanOrEqual(0);
    expect(simulate(input, middle, 15, undefined, { goal: 1e9 }).reached).toBe(0);
  });
});
