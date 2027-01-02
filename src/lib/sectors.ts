// How the stock part of a portfolio divides among the eleven market sectors.
import { categoryOf, type Provider } from './categories';
import { positions } from './lookThrough';
import type { MarketCache, MarketEntry } from './market';
import type { Holding } from './types';

export const SECTORS = [
  'Technology',
  'Health care',
  'Financials',
  'Consumer discretionary',
  'Communication services',
  'Industrials',
  'Consumer staples',
  'Energy',
  'Utilities',
  'Real estate',
  'Materials',
] as const;
export type Sector = (typeof SECTORS)[number];

/** What you call a fund that spreads across sectors, when no lookup says how. */
export const MIXED = 'Mixed sector fund';
export type SectorChoice = Sector | typeof MIXED;
export const SECTOR_CHOICES: SectorChoice[] = [...SECTORS, MIXED];

/** The percent of your stock money in one sector at which it is pointed out, unless you choose another. */
export const SECTOR_LIMIT = 25;

/** Your limit as a fraction. Anything that is not a sensible percent gives the usual one. */
export const heavySector = (percent: number | undefined) =>
  (percent !== undefined && percent > 0 && percent <= 100 ? percent : SECTOR_LIMIT) / 100;

// The services word the same sector several ways.
const NAMES: [Sector, RegExp][] = [
  ['Real estate', /^real estate$/i],
  ['Technology', /^(information )?technology$/i],
  ['Health care', /^health ?care$|^life sciences$/i],
  ['Financials', /^financ(e|ials|ial services)$/i],
  ['Consumer discretionary', /^consumer (discretionary|cyclical)$/i],
  ['Consumer staples', /^consumer (staples|defensive)$/i],
  ['Communication services', /^(tele)?communications?( services)?$/i],
  ['Industrials', /^industrials?$/i],
  ['Energy', /^energy$/i],
  ['Utilities', /^utilities$/i],
  ['Materials', /^(basic )?materials$/i],
];
export const sectorNamed = (name: string | undefined) => NAMES.find(([, pattern]) => pattern.test(name?.trim() ?? ''))?.[0];

// SEC industry codes, narrow ranges before the wide ones around them. Only roughly the market's own sectors.
const CODES: [from: number, to: number, Sector][] = [
  [1220, 1389, 'Energy'],
  [1000, 1499, 'Materials'],
  [1520, 1539, 'Consumer discretionary'],
  [1500, 1799, 'Industrials'],
  [2000, 2199, 'Consumer staples'],
  [2200, 2399, 'Consumer discretionary'],
  [2500, 2599, 'Consumer discretionary'],
  [2700, 2799, 'Communication services'],
  [2830, 2836, 'Health care'],
  [2840, 2849, 'Consumer staples'],
  [2900, 2999, 'Energy'],
  [2400, 3399, 'Materials'],
  [3570, 3579, 'Technology'],
  [3630, 3659, 'Consumer discretionary'],
  [3660, 3699, 'Technology'],
  [3700, 3716, 'Consumer discretionary'],
  [3840, 3851, 'Health care'],
  [3800, 3899, 'Technology'],
  [3900, 3999, 'Consumer discretionary'],
  [3400, 3799, 'Industrials'],
  [4610, 4619, 'Energy'],
  [4920, 4923, 'Energy'],
  [4950, 4959, 'Industrials'],
  [4800, 4899, 'Communication services'],
  [4900, 4999, 'Utilities'],
  [4000, 4799, 'Industrials'],
  [5122, 5122, 'Health care'],
  [5140, 5149, 'Consumer staples'],
  [5000, 5199, 'Industrials'],
  [5331, 5331, 'Consumer staples'],
  [5400, 5499, 'Consumer staples'],
  [5912, 5912, 'Consumer staples'],
  [5200, 5999, 'Consumer discretionary'],
  [6324, 6324, 'Health care'],
  [6500, 6599, 'Real estate'],
  [6798, 6798, 'Real estate'],
  [6000, 6799, 'Financials'],
  [7370, 7379, 'Technology'],
  [7300, 7399, 'Industrials'],
  [7800, 7899, 'Communication services'],
  [7000, 7999, 'Consumer discretionary'],
  [8000, 8099, 'Health care'],
  [8700, 8799, 'Industrials'],
];
export function sectorOfCode(sic: string | undefined) {
  const code = Number(sic);
  return CODES.find(([from, to]) => code >= from && code <= to)?.[2];
}

const companySector = (entry: MarketEntry | undefined) => sectorNamed(entry?.earnings?.sector) ?? sectorOfCode(entry?.details?.sic);

type Family = 'fidelity' | 'vanguard' | 'spdr' | 'ishares';
const FAMILIES: Family[] = ['fidelity', 'vanguard', 'spdr', 'ishares'];

/** Widely held funds and companies to start reading from. Examples, not recommendations. */
export const PICKS: Record<Sector, { funds: Record<Family, string>; companies: string[] }> = {
  'Technology': {
    funds: { fidelity: 'FTEC', vanguard: 'VGT', spdr: 'XLK', ishares: 'IYW' },
    companies: ['AAPL', 'MSFT', 'NVDA', 'AVGO', 'ORCL'],
  },
  'Health care': {
    funds: { fidelity: 'FHLC', vanguard: 'VHT', spdr: 'XLV', ishares: 'IYH' },
    companies: ['LLY', 'UNH', 'JNJ', 'ABBV', 'MRK'],
  },
  'Financials': {
    funds: { fidelity: 'FNCL', vanguard: 'VFH', spdr: 'XLF', ishares: 'IYF' },
    companies: ['BRK.B', 'JPM', 'V', 'MA', 'BAC'],
  },
  'Consumer discretionary': {
    funds: { fidelity: 'FDIS', vanguard: 'VCR', spdr: 'XLY', ishares: 'IYC' },
    companies: ['AMZN', 'TSLA', 'HD', 'MCD', 'LOW'],
  },
  'Communication services': {
    funds: { fidelity: 'FCOM', vanguard: 'VOX', spdr: 'XLC', ishares: 'IYZ' },
    companies: ['GOOGL', 'META', 'NFLX', 'DIS', 'VZ'],
  },
  'Industrials': {
    funds: { fidelity: 'FIDU', vanguard: 'VIS', spdr: 'XLI', ishares: 'IYJ' },
    companies: ['GE', 'CAT', 'UNP', 'HON', 'RTX'],
  },
  'Consumer staples': {
    funds: { fidelity: 'FSTA', vanguard: 'VDC', spdr: 'XLP', ishares: 'IYK' },
    companies: ['PG', 'COST', 'WMT', 'KO', 'PEP'],
  },
  'Energy': {
    funds: { fidelity: 'FENY', vanguard: 'VDE', spdr: 'XLE', ishares: 'IYE' },
    companies: ['XOM', 'CVX', 'COP', 'EOG', 'SLB'],
  },
  'Utilities': {
    funds: { fidelity: 'FUTY', vanguard: 'VPU', spdr: 'XLU', ishares: 'IDU' },
    companies: ['NEE', 'SO', 'DUK', 'AEP', 'D'],
  },
  'Real estate': {
    funds: { fidelity: 'FREL', vanguard: 'VNQ', spdr: 'XLRE', ishares: 'IYR' },
    companies: ['PLD', 'AMT', 'EQIX', 'O', 'SPG'],
  },
  'Materials': {
    funds: { fidelity: 'FMAT', vanguard: 'VAW', spdr: 'XLB', ishares: 'IYM' },
    companies: ['LIN', 'SHW', 'APD', 'FCX', 'ECL'],
  },
};

/** Your fund family's sector fund, or the three most common ones. Schwab has none but for real estate. */
export function sectorFunds(sector: Sector, provider: Provider = 'any') {
  const { funds } = PICKS[sector];
  const own = FAMILIES.find((f) => f === provider);
  if (own) return [funds[own]];
  if (provider === 'schwab' && sector === 'Real estate') return ['SCHH'];
  return [funds.spdr, funds.vanguard, funds.fidelity];
}

const sectorOfFund = (symbol: string) => SECTORS.find((s) => Object.values(PICKS[s].funds).includes(symbol));

/** One holding's money in one sector. A fund puts only part of itself there. */
export interface Part {
  symbol: string;
  kind: 'stock' | 'fund';
  amount: number;
  /** Share of the holding that is in this sector. */
  of: number;
}

export function sectorAllocation(holdings: Holding[], cache: MarketCache) {
  const values = Object.fromEntries(SECTORS.map((s) => [s, 0])) as Record<Sector, number>;
  const bySymbol = new Map(holdings.map((h) => [h.symbol, h]));
  const parts = Object.fromEntries(SECTORS.map((s) => [s, [] as Part[]])) as Record<Sector, Part[]>;
  const unidentified: string[] = [];
  /** The money with no sector, by holding. */
  const unplaced: Part[] = [];
  let unknown = 0;
  /** Money in funds you call mixed that no lookup has split. */
  const mixedParts: Part[] = [];
  let mixed = 0;
  /** Funds the lookups do split, with the sector they hold most of. */
  const spread: { symbol: string; amount: number; largest: Sector; of: number }[] = [];
  const chosen = new Map(holdings.filter((h) => h.sector).map((h) => [h.symbol, h.sector!]));
  /** Bonds and cash, which belong to no sector. */
  let outside = 0;
  let total = 0;

  for (const p of positions(holdings, cache).positions) {
    const category = categoryOf(bySymbol.get(p.symbol)!);
    if (p.kind === 'cash' || category === 'cash' || category === 'bonds') {
      outside += p.value;
      continue;
    }
    total += p.value;
    let placed = 0;
    const found: [Sector, number][] = [];
    const place = (sector: Sector, amount: number) => {
      values[sector] += amount;
      placed += amount;
      if (amount > 0) found.push([sector, amount]);
      if (amount > 0) parts[sector].push({ symbol: p.symbol, kind: p.kind === 'stock' ? 'stock' : 'fund', amount, of: amount / p.value });
    };
    const yours = chosen.get(p.symbol);
    if (yours && yours !== MIXED) {
      place(yours, p.value);
    } else if (p.kind === 'stock') {
      const sector = companySector(cache[p.symbol]) ?? (category === 'reit' ? 'Real estate' : undefined);
      if (sector) place(sector, p.value);
    } else {
      for (const [name, weight] of p.profile?.sectors ?? []) {
        const sector = sectorNamed(name);
        if (!sector) continue;
        place(sector, p.value * weight);
      }
      // A fund made for one sector needs no looking up.
      const only = sectorOfFund(p.symbol) ?? (category === 'reit' ? 'Real estate' : undefined);
      if (!placed && only) place(only, p.value);
    }
    // A fund's weights may fall a little short of the whole; only name it when most is missing.
    if (yours !== MIXED && p.value - placed > p.value / 2) unidentified.push(p.symbol);
    const left = Math.max(p.value - placed, 0);
    if (p.kind === 'fund' && found.length > 1) {
      const [largest, amount] = found.reduce((a, b) => (b[1] > a[1] ? b : a));
      spread.push({ symbol: p.symbol, amount: p.value, largest, of: amount / p.value });
    }
    if (yours === MIXED) {
      if (left > p.value * 0.02) {
        mixedParts.push({ symbol: p.symbol, kind: 'fund', amount: left, of: left / p.value });
        mixed += left;
      }
      continue;
    }
    // Pennies left over from a fund's rounded weights are not worth listing.
    if (left > p.value * 0.02) unplaced.push({ symbol: p.symbol, kind: p.kind === 'stock' ? 'stock' : 'fund', amount: left, of: left / p.value });
    unknown += left;
  }

  for (const s of SECTORS) parts[s].sort((a, b) => b.amount - a.amount);
  unplaced.sort((a, b) => b.amount - a.amount);
  mixedParts.sort((a, b) => b.amount - a.amount);
  spread.sort((a, b) => b.amount - a.amount);
  const shares = Object.fromEntries(SECTORS.map((s) => [s, total ? values[s] / total : 0])) as Record<Sector, number>;
  /** Largest first, then in the usual order. */
  const ranked = [...SECTORS].sort((a, b) => values[b] - values[a]);
  return { values, shares, parts, ranked, total, outside, unknown, unknownShare: total ? unknown / total : 0, unidentified, unplaced, mixed, mixedShare: total ? mixed / total : 0, mixedParts, spread };
}
