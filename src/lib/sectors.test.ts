import { describe, expect, it } from 'vitest';
import type { MarketCache } from './market';
import { overview } from './overview';
import { sectorAllocation, sectorFunds, sectorNamed, sectorOfCode } from './sectors';

const h = (symbol: string, price: number, more = {}) => ({ id: symbol, symbol, shares: 1, price, ...more });

const cache: MarketCache = {
  VTI: { profile: { sectors: [['INFORMATION TECHNOLOGY', 0.3], ['HEALTH CARE', 0.7]], holdings: [] } },
  MSFT: { earnings: { sector: 'TECHNOLOGY' } },
  XOM: { details: { type: 'CS', sic: '2911' } },
};

describe('sectors', () => {
  it('reads the names and codes the services use', () => {
    expect(sectorNamed('CONSUMER CYCLICAL')).toBe('Consumer discretionary');
    expect(sectorNamed('REAL ESTATE')).toBe('Real estate');
    expect(sectorNamed('LIFE SCIENCES')).toBe('Health care');
    expect(sectorNamed('MANUFACTURING')).toBeUndefined();
    expect(sectorOfCode('3674')).toBe('Technology');
    expect(sectorOfCode('2834')).toBe('Health care');
    expect(sectorOfCode('6798')).toBe('Real estate');
    expect(sectorOfCode(undefined)).toBeUndefined();
  });

  it('splits funds by their weights and places stocks whole, leaving out bonds and cash', () => {
    const a = sectorAllocation(
      [h('VTI', 100), h('MSFT', 50), h('XOM', 30), h('NEW', 20), h('BND', 500), h('SPAXX', 1, { shares: 40, cash: true })],
      cache,
    );
    expect(a.total).toBe(200);
    expect(a.outside).toBe(540);
    expect(a.values).toMatchObject({ Technology: 80, 'Health care': 70, Energy: 30 });
    expect(a.ranked.slice(0, 3)).toEqual(['Technology', 'Health care', 'Energy']);
    expect(a.unknown).toBeCloseTo(20);
    expect(a.unidentified).toEqual(['NEW']);
  });

  it('says which holdings make up each sector', () => {
    const { parts, values } = sectorAllocation([h('VTI', 100), h('MSFT', 50), h('XLE', 10)], cache);
    expect(parts.Technology).toEqual([
      { symbol: 'MSFT', kind: 'stock', amount: 50, of: 1 },
      { symbol: 'VTI', kind: 'fund', amount: 30, of: 0.3 },
    ]);
    expect(values.Energy).toBe(10); // a sector fund needs no lookup
  });

  it('puts a holding where you say, and lists what has no sector', () => {
    const before = sectorAllocation([h('VTI', 100), h('NEW', 20)], cache);
    expect(before.unplaced).toEqual([{ symbol: 'NEW', kind: 'stock', amount: 20, of: 1 }]);
    const after = sectorAllocation([h('NEW', 20, { sector: 'Utilities' }), h('MSFT', 50, { sector: 'Communication services' })], cache);
    expect(after.values).toMatchObject({ Utilities: 20, 'Communication services': 50, Technology: 0 });
    expect(after.unplaced).toEqual([]);
  });

  it('keeps mixed funds apart, unless a lookup can split them', () => {
    const mix = { sector: 'Mixed sector fund' as const, stock: false };
    const a = sectorAllocation([h('ODD', 40, mix), h('VTI', 100, mix), h('MSFT', 60)], cache);
    expect(a.mixed).toBe(40);
    expect(a.unknown).toBe(0);
    expect(a.unidentified).toEqual([]);
    expect(a.mixedParts.map((p) => p.symbol)).toEqual(['ODD']);
    expect(a.values).toMatchObject({ Technology: 90, 'Health care': 70 });
    expect(a.spread).toEqual([{ symbol: 'VTI', amount: 100, largest: 'Health care', of: 0.7 }]);
  });

  it('offers funds from your family, or the common ones', () => {
    expect(sectorFunds('Energy', 'fidelity')).toEqual(['FENY']);
    expect(sectorFunds('Energy')).toEqual(['XLE', 'VDE', 'FENY']);
    expect(sectorFunds('Real estate', 'schwab')).toEqual(['SCHH']);
  });

  it('is checked on the overview', () => {
    const sectors = (symbols: string[]) => overview(symbols.map((s) => h(s, 100)), {}, cache).checks.find((c) => c.title === 'Sectors');
    expect(sectors(['MSFT'])).toMatchObject({ status: 'attention', detail: expect.stringContaining('Technology 100%') });
    expect(sectors(['NEW'])?.status).toBe('unknown');
    expect(sectors(['BND'])).toBeUndefined();
    const raised = (sectorLimit: number) =>
      overview([h('VTI', 100)], { sectorLimit }, cache).checks.find((c) => c.title === 'Sectors')?.status;
    expect(raised(80)).toBe('ok');
    expect(raised(70)).toBe('attention');
    expect(raised(0)).toBe('attention'); // not a sensible limit, so 25% applies
  });
});
