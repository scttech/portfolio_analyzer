import { afterEach, describe, expect, it } from 'vitest';
import { categorize, isStock, setNoCategory } from './categories';
import { classify, fromFundName } from './classify';
import { applyMarket, mergeCaches, readBackupCache } from './market';
import { tickerDetails, type Get } from './massive';

const h = (symbol: string, more = {}) => ({ id: symbol, symbol, shares: 1, ...more });

afterEach(() => setNoCategory(undefined));

describe('classifying from lookups', () => {
  it('reads the kind of security and the industry', () => {
    expect(classify({ details: { type: 'CS', sic: '3571' } })).toEqual({ stock: true, category: 'us' });
    expect(classify({ details: { type: 'CS', sic: '6798' } })).toEqual({ stock: true, category: 'reit' });
    expect(classify({ details: { type: 'ADRC' } })).toEqual({ stock: true, category: 'intl' });
    expect(classify({ details: { type: 'WARRANT' } })).toEqual({});
    expect(classify(undefined)).toEqual({});
  });

  it('uses the country and sector Alpha Vantage gives', () => {
    expect(classify({ earnings: { country: 'Ireland' } }).category).toBe('intl');
    expect(classify({ earnings: { country: 'USA', sector: 'REAL ESTATE' } }).category).toBe('reit');
    expect(classify({ earnings: { sector: 'ENERGY' } }).category).toBe('us');
  });

  it('goes by the name for funds, and says nothing when the name does not', () => {
    expect(classify({ details: { type: 'ETF', name: 'Acme International Bond ETF' } })).toEqual({ stock: false, category: 'bonds' });
    expect(classify({ details: { type: 'ETF', name: 'Acme Innovation ETF' } })).toEqual({ stock: false, category: undefined });
    expect(fromFundName('Acme Emerging Markets ETF')).toBe('intl');
    expect(fromFundName('Acme S&P 500 ETF')).toBe('us');
    expect(fromFundName('Acme U.S. Dividend Equity ETF')).toBe('dividend');
    expect(fromFundName('Acme 0-3 Month Treasury ETF')).toBe('cash');
  });

  it('puts the answer on the holding, behind your own choice', () => {
    const entry = { details: { type: 'ADRC' } };
    const found = applyMarket(h('TSM'), entry);
    expect(found).toMatchObject({ found: 'intl', foundStock: true });
    expect(categorize(found)).toEqual({ category: 'intl', source: 'lookup' });
    expect(categorize({ ...found, category: 'us' })).toEqual({ category: 'us', source: 'you' });
    expect(isStock({ ...found, stock: false })).toBe(false);
  });

  it('is kept by backups and merges', () => {
    const cache = { TSM: { details: { type: 'ADRC', name: 'TSMC', sic: '3674' }, detailsFetchedAt: '2026-12-01T00:00:00Z' }, XX: { details: null, detailsFetchedAt: '2026-12-01T00:00:00Z' } };
    expect(mergeCaches({}, readBackupCache(JSON.stringify({ market: cache })))).toEqual(cache);
  });

  it('asks Massive for one symbol, taking "not found" as an answer', async () => {
    let asked = '';
    const get: Get = async (url) => {
      asked = url;
      if (url.includes('NOPE')) return { status: 404, json: {} };
      return { status: 200, json: { results: { type: 'CS', name: 'Berkshire', sic_code: '6331' } } };
    };
    expect(await tickerDetails(get, 'BRK-B')).toEqual({ type: 'CS', name: 'Berkshire', sic: '6331' });
    expect(asked).toBe('/v3/reference/tickers/BRK.B');
    expect(await tickerDetails(get, 'NOPE')).toBeNull();
  });
});

describe('holdings with no category', () => {
  it('counts stocks as stock and leaves funds, unless you say otherwise', () => {
    const stock = h('NVDA');
    const fund = h('ODD', { name: 'Odd Strategy ETF' });
    expect(categorize(stock)).toEqual({ category: 'us', source: 'setting' });
    expect(categorize(fund)).toEqual({ source: 'none' });
    setNoCategory('none');
    expect(categorize(stock)).toEqual({ source: 'none' });
    setNoCategory('bonds');
    expect(categorize(fund)).toEqual({ category: 'bonds', source: 'setting' });
    expect(categorize(h('VTI'))).toEqual({ category: 'us', source: 'list' });
    setNoCategory('nonsense' as never);
    expect(categorize(stock).category).toBe('us');
  });
});
