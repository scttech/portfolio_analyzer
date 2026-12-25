import { describe, expect, it } from 'vitest';
import { combine } from './combine';
import { summarize } from './portfolio';
import type { Holding, Portfolio } from './types';

const holding = (symbol: string, shares: number, more: Partial<Holding> = {}): Holding => ({ id: symbol + shares, symbol, shares, ...more });
const portfolio = (id: string, holdings: Holding[], more: Partial<Portfolio> = {}): Portfolio => ({
  id,
  name: id,
  kind: 'current',
  holdings,
  updatedAt: '',
  ...more,
});

describe('all accounts', () => {
  it('needs two current portfolios with holdings', () => {
    const one = portfolio('a', [holding('VTI', 1)]);
    expect(combine([one, portfolio('b', []), portfolio('idea', [holding('VTI', 1)], { kind: 'potential' })])).toBeUndefined();
  });

  it('adds shares and values every account with the newest figures', () => {
    const all = combine([
      portfolio('new', [holding('VTI', 2, { price: 300, priceAsOf: '2026-12-20' })], { account: 'roth' }),
      portfolio('old', [holding('VTI', 3, { price: 250, priceAsOf: '2026-01-01', annualDividend: 4 })], { account: 'taxable' }),
      portfolio('idea', [holding('VTI', 100)], { kind: 'potential' }),
    ])!;
    expect(all.portfolio.holdings).toMatchObject([{ symbol: 'VTI', shares: 5, price: 300, annualDividend: 4 }]);
    expect(all.accounts.map((a) => [a.id, a.value, a.income])).toEqual([
      ['new', 600, 8],
      ['old', 900, 12],
    ]);
    expect(summarize(all.portfolio.holdings).value).toBe(1500);
    expect(all.portfolio.account).toBeUndefined();
    expect(all.heldIn('VTI')).toEqual(['new', 'old']);
  });

  it('keeps a typed figure and a shared account type', () => {
    const all = combine([
      portfolio('a', [holding('X', 1, { annualDividend: 2, dividendManual: true })], { account: 'ira' }),
      portfolio('b', [holding('X', 1, { annualDividend: 1, dividendAsOf: '2026-12-20' })], { account: 'ira' }),
    ])!;
    expect(all.portfolio.holdings[0].annualDividend).toBe(2);
    expect(all.portfolio.account).toBe('ira');
  });
});
