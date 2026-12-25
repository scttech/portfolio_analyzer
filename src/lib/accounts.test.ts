import { describe, expect, it } from 'vitest';
import { guessAccountType, withAccount } from './accounts';
import { parseCsv, accountsIn, onlyAccount, toHoldings, guessMapping } from './csv';
import { parseData } from './storage';

describe('account types', () => {
  it('lets the portfolio decide over the questionnaire', () => {
    expect(withAccount({ account: 'taxable' }, 'roth').account).toBe('sheltered');
    expect(withAccount({ account: 'mixed' }, 'taxable').account).toBe('taxable');
    expect(withAccount({ account: 'mixed' }, undefined).account).toBe('mixed');
  });

  it('guesses from broker account names', () => {
    expect(guessAccountType('ROTH IRA')).toBe('roth');
    expect(guessAccountType('Rollover IRA')).toBe('ira');
    expect(guessAccountType('ACME 401(K) PLAN')).toBe('ira');
    expect(guessAccountType('Individual - TOD')).toBe('taxable');
    expect(guessAccountType('Health Savings Account')).toBeUndefined();
  });

  it('separates the accounts in one export', () => {
    const table = parseCsv(
      'Account Number,Account Name,Symbol,Quantity\nX1,Individual - TOD,VTI,10\nX2,ROTH IRA,VTI,5\nX2,ROTH IRA,SCHD,3\n',
    );
    expect(accountsIn(table)).toEqual(['Individual - TOD', 'ROTH IRA']);
    const roth = toHoldings(onlyAccount(table, 'ROTH IRA'), guessMapping(table.headers)).holdings;
    expect(roth.map((h) => [h.symbol, h.shares])).toEqual([['VTI', 5], ['SCHD', 3]]);
    expect(accountsIn(parseCsv('Symbol,Quantity\nVTI,1\n'))).toEqual([]);
  });

  it('keeps the type in a backup and rejects an unknown one', () => {
    const text = (account: string) =>
      JSON.stringify({ version: 1, portfolios: [{ id: 'a', name: 'A', kind: 'current', account, holdings: [], updatedAt: '' }] });
    expect(parseData(text('roth')).portfolios[0].account).toBe('roth');
    expect(() => parseData(text('other'))).toThrow();
  });
});
