import { describe, expect, it } from 'vitest';
import { sortRows } from './tableSort';

describe('table sorting', () => {
  const rows = [{ s: 'B', n: 2 }, { s: 'A', n: undefined }, { s: 'C', n: 5 }, { s: 'D', n: 2 }];
  const symbols = (r: typeof rows) => r.map((x) => x.s).join('');

  it('keeps blanks last either way and ties in order', () => {
    expect(symbols(sortRows(rows, (r) => r.n, false))).toBe('BDCA');
    expect(symbols(sortRows(rows, (r) => r.n, true))).toBe('CBDA');
    expect(symbols(sortRows(rows, (r) => r.s, false))).toBe('ABCD');
    expect(symbols(rows)).toBe('BACD');
  });
});
