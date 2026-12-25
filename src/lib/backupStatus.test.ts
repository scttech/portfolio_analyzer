import { describe, expect, it } from 'vitest';
import { backedUp, backupDue, snoozed } from './backupStatus';
import type { AppData, Holding } from './types';

const data = (...holdings: Holding[]): AppData => ({
  version: 1,
  portfolios: [{ id: 'p', name: 'Mine', kind: 'current', holdings, updatedAt: '' }],
});
const vti: Holding = { id: '1', symbol: 'VTI', shares: 10 };
const now = new Date('2026-12-25T00:00:00Z');

describe('backup reminder', () => {
  it('stays quiet with nothing to lose', () => {
    expect(backupDue(data(), {}, now)).toBeUndefined();
  });

  it('asks before the first backup and after changes', () => {
    expect(backupDue(data(vti), {}, now)).toBe('never');
    const record = backedUp(data(vti), now);
    expect(backupDue(data(vti), record, now)).toBeUndefined();
    expect(backupDue(data({ ...vti, shares: 11 }), record, now)).toBe('changed');
  });

  it('ignores figures a lookup brings in', () => {
    const record = backedUp(data(vti), now);
    expect(backupDue(data({ ...vti, price: 300, annualDividend: 4, priceAsOf: '2026-12-24' }), record, now)).toBeUndefined();
    expect(backupDue(data({ ...vti, price: 300, priceManual: true }), record, now)).toBe('changed');
  });

  it('can be put off for a week', () => {
    const later = snoozed({}, now);
    expect(backupDue(data(vti), later, now)).toBeUndefined();
    expect(backupDue(data(vti), later, new Date('2027-01-02T00:00:00Z'))).toBe('never');
  });
});
