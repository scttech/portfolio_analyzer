import { describe, expect, it } from 'vitest';
import { incomeCalendar } from './calendar';
import { applyMarket, plan } from './market';
import { project, readSettings } from './projection';
import { parseData } from './storage';

const now = new Date('2026-12-24T12:00:00Z');
const flat = { name: 'flat', priceGrowth: 0, dividendGrowth: 0 };
const input = { value: 1000, yieldPct: 12, monthly: 100, years: 1, reinvest: false };

describe('projection', () => {
  it('adds contributions and pays dividends out', () => {
    const end = project(input, flat)[1];
    expect(end.value).toBeCloseTo(2200);
    expect(end.invested).toBe(2200);
    expect(end.paidOut).toBeCloseTo(186); // 1% a month on a balance rising 1000 to 2100
  });
  it('compounds reinvested dividends', () => {
    const end = project({ ...input, monthly: 0, reinvest: true }, flat)[1];
    expect(end.value).toBeCloseTo(1000 * 1.01 ** 12);
    expect(end.paidOut).toBe(0);
  });
  it('applies growth', () => {
    const end = project({ ...input, monthly: 0, yieldPct: 0 }, { ...flat, priceGrowth: 10 })[1];
    expect(end.value).toBeCloseTo(1100);
  });
});

describe('projection settings', () => {
  const growth = [{ priceGrowth: -2, dividendGrowth: 1 }];

  it('survive a backup round trip', () => {
    const backup = JSON.stringify({ version: 1, portfolios: [], profile: { projection: { years: 8, reinvest: false, growth } } });
    const read = readSettings(parseData(backup).profile?.projection);
    expect(read).toMatchObject({ years: 8, reinvest: false });
    expect(read.scenarios[0]).toMatchObject(growth[0]);
  });
  it('fall back to defaults when absent or damaged', () => {
    expect(readSettings()).toMatchObject({ years: 20, reinvest: true });
    expect(readSettings({ years: 999 }).years).toBe(20);
  });
});

describe('income calendar', () => {
  const cache = {
    AAA: {
      payments: [
        { exDate: '2026-03-01', payDate: '2026-03-15', amount: 1 },
        { exDate: '2026-09-01', payDate: '2026-09-15', amount: 1 },
      ],
    },
  };
  const { months, unscheduled } = incomeCalendar(
    [
      { id: '1', symbol: 'AAA', shares: 10, annualDividend: 2 },
      { id: '2', symbol: 'BBB', shares: 10, annualDividend: 1 },
      { id: '3', symbol: 'SPAXX', shares: 1200, annualDividend: 0.04, cash: true },
    ],
    cache,
    now,
  );

  it('places payments in last year’s months and spreads only cash', () => {
    expect(months[0].label).toBe('Dec 26');
    expect(months[3].total).toBeCloseTo(14); // March: 10 + 4 cash
    expect(months[1].total).toBeCloseTo(4);
  });
  it('lists holdings with no schedule separately', () => {
    expect(unscheduled).toEqual([{ symbol: 'BBB', annual: 10 }]);
  });
});

describe('schedules for broker figures', () => {
  const broker = { id: '1', symbol: 'AAA', shares: 1, price: 10, priceAsOf: '2026-12-24', annualDividend: 2, dividendAsOf: '2026-12-24' };

  it('looks them up after holdings with nothing', () => {
    const jobs = plan([broker, { ...broker, id: '2', symbol: 'BBB', annualDividend: undefined, dividendAsOf: undefined }], {}, now);
    expect(jobs.map((j) => j.symbol)).toEqual(['BBB', 'AAA']);
  });
  it('keeps the broker figure when the service has no data', () => {
    expect(applyMarket(broker, { payments: [] }, now).annualDividend).toBe(2);
  });
});
