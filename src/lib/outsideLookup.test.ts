// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fakeApi } from '../test/fakeApi';
import { savedCache, useKeys } from '../test/render';
import { fetchAll, fetchState, items } from './fetchAll';
import { loadCache } from './market';
import { lookupOutside, pendingLookups } from './outsideFunds';
import { usage } from './usage';

describe('looking up funds you do not hold', () => {
  it('gets prices, dividends, make-up and past prices', async () => {
    useKeys({ alpha: true, massive: true });
    const calls = fakeApi();
    expect(await lookupOutside(['SCHD'], true)).toBe('');
    expect(calls).toEqual(['massive:closes', 'massive:dividends:SCHD', 'alpha:ETF_PROFILE:SCHD', 'massive:weeks:SCHD']);
    expect(savedCache().SCHD.weeks!.length).toBeGreaterThan(50);
    expect(pendingLookups(['SCHD'], loadCache(), true)).toEqual({ pending: [], requests: 0 });
  });

  it('uses Alpha Vantage alone without a Massive key', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    expect(pendingLookups(['SCHD'], {}, false)).toEqual({ pending: ['SCHD'], requests: 3 });
    await lookupOutside(['SCHD'], false);
    expect(calls).toEqual(['alpha:GLOBAL_QUOTE:SCHD', 'alpha:DIVIDENDS:SCHD', 'alpha:ETF_PROFILE:SCHD']);
  });

  it('reports unknown symbols and failures', async () => {
    useKeys({ alpha: true });
    fakeApi({ unknown: ['NOPE'] });
    expect(await lookupOutside(['NOPE'], false)).toBe('No price found for: NOPE.');
    fakeApi({ limited: true });
    expect(await lookupOutside(['SCHD'], false)).toMatch(/^Stopped: .* kept\.$/);
    expect(usage().remaining).toBe(0);
  });
});

describe('fetching everything', () => {
  const list = items([{ id: 'p', name: 'p', kind: 'current', updatedAt: '', holdings: [{ id: '1', symbol: 'VTI', shares: 1 }] }]);

  it('saves as it goes and finishes', async () => {
    useKeys({ alpha: true, massive: true });
    const calls = fakeApi();
    await fetchAll(list);
    expect(fetchState()).toMatchObject({ running: false, message: 'Done.' });
    expect(calls).toContain('alpha:ETF_PROFILE:VTI');
    expect(savedCache().VTI).toMatchObject({ price: 50 });
    expect(savedCache().VTI.weeks!.length).toBeGreaterThan(50);
  });

  it('reports a failure', async () => {
    useKeys({ alpha: true });
    fakeApi({ offline: true });
    await fetchAll(list);
    expect(fetchState().message).toMatch(/^Stopped: .* Anything already fetched has been kept\.$/);
  });
});
