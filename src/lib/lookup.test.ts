// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { savedCache, useKeys } from '../test/render';
import { fakeApi } from '../test/fakeApi';
import { LimitError } from './alphaVantage';
import { failureMessage, lookupSession, requestBudget } from './lookup';
import { saveCache } from './market';
import { DAILY_LIMIT, usage } from './usage';

const answer = { A: { price: 2, priceFetchedAt: '2026-02-01' } };

describe('a run of lookups', () => {
  it('saves each answer over what is stored now, and counts them', () => {
    const onSaved = vi.fn();
    const onAnswer = vi.fn();
    const session = lookupSession({ onSaved, onAnswer });
    saveCache({ B: { price: 9 } }); // saved elsewhere meanwhile
    session.keep(answer, 'A');
    expect(savedCache()).toMatchObject({ A: { price: 2 }, B: { price: 9 } });
    expect(onSaved).toHaveBeenCalledWith(session.cache);
    expect(onAnswer).toHaveBeenCalledWith('A', 1);
    expect(session).toMatchObject({ answers: 1, full: false });
  });

  it('keeps answers the browser cannot save, and says so', async () => {
    useKeys({ massive: true });
    fakeApi();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    const session = lookupSession();
    session.keep(answer, 'A');
    expect(session.full).toBe(true);
    expect(session.cache.A.price).toBe(2);
    const other = lookupSession();
    await other.massive(['KO']);
    expect(other.full).toBe(true);
    expect(other.cache.KO.price).toBe(50);
    spy.mockRestore();
  });

  it('gives each lookup what is left of the day, and remembers a refusal', () => {
    expect(requestBudget().maxRequests).toBe(DAILY_LIMIT);
    expect(failureMessage(new Error('No.'))).toBe('Stopped: No. Anything already fetched has been kept.');
    expect(usage().remaining).toBe(DAILY_LIMIT);
    failureMessage(new LimitError('Enough.'));
    expect(usage().remaining).toBe(0);
  });
});
