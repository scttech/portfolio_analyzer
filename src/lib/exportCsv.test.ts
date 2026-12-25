import { describe, expect, it } from 'vitest';
import { guessMapping, parseCsv, toHoldings } from './csv';
import { csvFilename, portfolioCsv } from './exportCsv';
import type { Portfolio } from './types';

const portfolio: Portfolio = {
  id: 'p',
  name: 'Idea',
  kind: 'potential',
  updatedAt: 'x',
  holdings: [
    { id: '1', symbol: 'SCHD', name: '=HYPERLINK("x"), fund', shares: 10, price: 27, annualDividend: 1 },
    { id: '2', symbol: 'FDVV', shares: 0, targetAmount: 500 },
    { id: '3', symbol: 'SPAXX', shares: 200, price: 1, annualDividend: 0.04, cash: true },
  ],
};

describe('CSV export', () => {
  const text = portfolioCsv(portfolio);

  it('can be imported again', () => {
    const table = parseCsv(text);
    const { holdings } = toHoldings(table, guessMapping(table.headers));
    expect(holdings).toHaveLength(2); // the unpriced holding has no shares yet
    expect(holdings[0]).toMatchObject({ symbol: 'SCHD', shares: 10, price: 27, annualDividend: 1 });
    expect(holdings[1]).toMatchObject({ symbol: 'SPAXX', cash: true, shares: 200, annualDividend: 0.04 });
  });
  it('lists unpriced holdings with their planned amount', () => {
    expect(text).toContain('FDVV,,Dividend stocks,,,,500,,');
  });
  it('neutralizes formula text', () => {
    expect(text).toContain(`"'=HYPERLINK`);
  });
  it('makes a safe file name', () => {
    expect(csvFilename('My idea: 2/3', '2026-12-24')).toBe('my-idea-2-3-2026-12-24.csv');
    expect(csvFilename('***', '2026-12-24')).toBe('portfolio-2026-12-24.csv');
  });
});
