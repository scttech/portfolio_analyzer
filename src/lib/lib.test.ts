import { describe, expect, it } from 'vitest';
import { guessMapping, parseCsv, parseNumber, toHoldings } from './csv';
import { addHoldings, prepareImport, summarize } from './portfolio';
import { parseData } from './storage';

const sample = `"Positions for account XXXX-1234 as of 12/24/2026"

"Symbol","Description","Quantity","Price","Cost Basis Total"
"AAA","Alpha Fund","10","$20.00","$150.00"
"AAA","Alpha Fund","30","$20.00","$570.00"
"BRK.B","Berk","1,000","$1,234.50","--"
"Cash & Cash Investments","","--","",""
"Account Total","","","$999.00",""
`;

describe('CSV import', () => {
  const table = parseCsv(sample);
  const { holdings, skipped } = toHoldings(table, guessMapping(table.headers));

  it('finds the header below title lines and guesses columns', () => {
    expect(guessMapping(table.headers)).toEqual({ symbol: 0, shares: 2, name: 1, price: 3, costTotal: 4 });
  });
  it('merges lots and averages cost', () => {
    expect(holdings[0]).toMatchObject({ symbol: 'AAA', shares: 40, price: 20, costPerShare: 18 });
  });
  it('reads formatted numbers and skips non-holdings', () => {
    expect(holdings[1]).toMatchObject({ symbol: 'BRK.B', shares: 1000, price: 1234.5 });
    expect(holdings[1].costPerShare).toBeUndefined();
    expect(skipped).toHaveLength(2);
  });
  it('parses edge-case numbers', () => {
    expect(parseNumber('(12.50)')).toBe(-12.5);
    expect(parseNumber('n/a')).toBeUndefined();
    expect(parseNumber('')).toBeUndefined();
  });
});

describe('money market cash', () => {
  const table = parseCsv(`Account Number,Symbol,Description,Quantity,Last Price,Current Value,Average Cost Basis
X1,SPAXX**,HELD IN MONEY MARKET,,,$1500.25,
X2,SPAXX**,HELD IN MONEY MARKET,,,$499.75,
X1,Pending Activity,,,,$10.00,
X1,ZZZ,SOME MONEY MARKET ETF,2,$100.10,$200.20,$100.00
`);
  const { holdings, skipped } = toHoldings(table, guessMapping(table.headers));

  it('imports cash from its dollar value and merges accounts', () => {
    expect(holdings[0]).toMatchObject({ symbol: 'SPAXX', cash: true, shares: 2000, price: 1 });
    expect(skipped).toHaveLength(1);
  });
  it('leaves money market ETFs as ordinary holdings', () => {
    expect(holdings[1].cash).toBeUndefined();
  });
  it('counts the typed yield as income and keeps it on re-import', () => {
    const typed = { ...holdings[0], annualDividend: 0.04, dividendManual: true };
    expect(summarize([typed])).toMatchObject({ value: 2000, income: 80, yieldPct: 4 });
    expect(prepareImport([holdings[0]], [typed], '2026-12-24')[0]).toMatchObject({ annualDividend: 0.04 });
  });
});

describe('broker income column', () => {
  const table = parseCsv('Symbol,Quantity,Last Price,Est. Annual Income\nAAA,50,$20.00,$60.00\nBBB,5,$10.00,--\n');
  const { holdings } = toHoldings(table, guessMapping(table.headers));

  it('stores income per share', () => {
    expect(holdings[0].annualDividend).toBe(1.2);
    expect(holdings[1].annualDividend).toBeUndefined();
  });
  it('does not replace a typed figure', () => {
    const typed = { ...holdings[0], annualDividend: 2, dividendManual: true };
    expect(prepareImport([holdings[0]], [typed], '2026-12-24')[0].annualDividend).toBe(2);
  });
});

describe('summary', () => {
  it('computes yield only from holdings with price and dividend', () => {
    const s = summarize([
      { id: '1', symbol: 'A', shares: 10, price: 100, annualDividend: 4 },
      { id: '2', symbol: 'B', shares: 10, price: 100 },
      { id: '3', symbol: 'C', shares: 10, annualDividend: 1 },
    ]);
    expect(s).toEqual({ value: 2000, income: 50, yieldPct: 4, missingPrice: 1, missingDividend: 1 });
  });
  it('drops average cost when one lot has none', () => {
    const [h] = addHoldings(
      [{ id: '1', symbol: 'A', shares: 1, costPerShare: 5 }],
      [{ id: '2', symbol: 'A', shares: 1 }],
    );
    expect(h.costPerShare).toBeUndefined();
  });
});

describe('backup validation', () => {
  it('rejects bad files', () => {
    expect(() => parseData('nope')).toThrow(/JSON/);
    expect(() => parseData('{"version":1,"portfolios":[{"id":"x"}]}')).toThrow(/backup/);
  });
});
