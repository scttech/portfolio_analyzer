import { describe, expect, it } from 'vitest';
import { readOverview } from './alphaVantage';
import { mergeCaches, readBackupCache } from './market';
import { lookupEarnings, needsEarnings, payout } from './payout';

const ibm = { Symbol: 'IBM', Sector: 'TECHNOLOGY', DividendPerShare: '6.74', EPS: '11.72', DilutedEPSTTM: '11.72' };

describe('payout', () => {
  it('reads company figures and nothing from a fund', () => {
    expect(readOverview(ibm)).toEqual({ eps: 11.72, dividend: 6.74, sector: 'TECHNOLOGY' });
    expect(readOverview({})).toBeUndefined();
    expect(readOverview({ Symbol: 'X', EPS: 'None', DividendPerShare: '-', Sector: 'None' })).toEqual({});
  });

  it('divides dividends by earnings, and calls out a loss', () => {
    expect(payout({ eps: 4, dividend: 1 })).toEqual({ kind: 'ratio', ratio: 0.25 });
    expect(payout({ eps: -1, dividend: 1 })).toEqual({ kind: 'loss' });
    expect(payout({ eps: 4, dividend: 0 })).toBeUndefined();
    expect(payout(null)).toBeUndefined();
  });

  it('saves each answer, including none, and keeps it in backups', async () => {
    const send = async (_: string, symbol: string) => (symbol === 'IBM' ? ibm : {});
    let cache = {};
    await lookupEarnings(['IBM', 'FUND'], 'k', {}, (next) => (cache = next), { send: send as never, gapMs: 0 });
    expect(cache).toMatchObject({ IBM: { earnings: { eps: 11.72 } }, FUND: { earnings: null } });
    expect(needsEarnings((cache as Record<string, object>).FUND)).toBe(false);
    expect(mergeCaches({}, readBackupCache(JSON.stringify({ market: cache })))).toEqual(cache);
  });
});
