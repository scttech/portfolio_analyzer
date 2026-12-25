import { describe, expect, it } from 'vitest';
import type { MarketCache } from './market';
import { defaultOutside, outsideHoldings } from './outsideFunds';
import { allocate, missingData, suggestAdds } from './suggestAdds';
import type { Holding } from './types';

const held: Holding[] = [{ id: '1', symbol: 'VYM', shares: 100, price: 100, annualDividend: 2 }];
const recent = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
const cache: MarketCache = { SCHD: { price: 50, payments: [{ exDate: recent, amount: 3 }], adjusted: true } };

describe('funds you do not hold', () => {
  it('offers those with figures and reports the rest, leaving out what is held', () => {
    const r = outsideHoldings(['SCHD', 'VYM', 'DGRO'], held, held, cache);
    expect(r.ready).toMatchObject([{ symbol: 'SCHD', shares: 0, price: 50, annualDividend: 3 }]);
    expect(r.waiting).toEqual(['DGRO']);
  });

  it('can be suggested, by adding or by splitting afresh', () => {
    const all = [...held, ...outsideHoldings(['SCHD'], held, held, cache).ready];
    const added = suggestAdds(all, cache, { income: 500, prefer: 'yield' });
    expect(added.adds).toMatchObject([{ symbol: 'SCHD' }]);
    expect(added.spent).toBeCloseTo(5000, 0);

    const split = allocate(all, cache, { income: 500, prefer: 'yield', maxHolding: 0.5 });
    expect(split.rows.map((x) => x.symbol)).toEqual(['SCHD', 'VYM']);
    expect(split.have).toBeCloseTo(10000);
  });

  it('lists their missing fund details like any fund', () => {
    const all = [...held, ...outsideHoldings(['SCHD'], held, held, cache).ready];
    expect(missingData(all, cache).companies).toContain('SCHD');
  });

  it('starts from dividend funds, Fidelity first when favored', () => {
    expect(defaultOutside()).toContain('SCHD');
    expect(defaultOutside('fidelity')[0]).toBe('FDVV');
  });
});
