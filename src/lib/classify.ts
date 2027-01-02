// Works out what a holding is from what the lookup services say about its symbol.
import type { Category } from './categories';
import type { MarketEntry } from './market';

/** From Massive's reference data. */
export interface Details {
  /** Its code for the kind of security: CS common stock, ADRC depositary receipt, ETF and so on. */
  type?: string;
  name?: string;
  /** The SEC's industry code, for companies. */
  sic?: string;
}

export interface Found {
  category?: Category;
  stock?: boolean;
}

const REIT_SIC = '6798';
const FUND_TYPES = ['ETF', 'ETN', 'ETV', 'ETS', 'FUND'];

// Checked in order, so an international bond fund counts as bonds.
const FUND_NAMES: [Category, RegExp][] = [
  ['cash', /money market|\b0-3 month|treasury bill|t-bill|floating rate treasury/i],
  ['bonds', /\bbonds?\b|treasury|fixed[- ]income|aggregate|municipal|\btips\b|corporate debt/i],
  ['reit', /real estate|\breits?\b/i],
  ['intl', /international|\bintl\b|emerging|developed|ex[- ]u\.?s\b|\beafe\b|europe|japan|china|india|pacific/i],
  ['dividend', /dividend|equity income|premium income/i],
  ['us', /s&p ?(500|400|600|mid|small)|total (stock )?market|nasdaq|russell|dow jones|u\.?s\.? (equity|large|mid|small|broad)/i],
];

/** A fund's name usually says what it holds. Undefined when it does not. */
export const fromFundName = (name: string) => FUND_NAMES.find(([, pattern]) => pattern.test(name))?.[0];

/** What the saved lookups for one symbol say. Empty when they say nothing. */
export function classify(entry: MarketEntry | undefined): Found {
  const details = entry?.details;
  const company = entry?.earnings;
  const type = details?.type;

  if (entry?.profile || (type && FUND_TYPES.includes(type))) {
    return { stock: false, category: details?.name ? fromFundName(details.name) : undefined };
  }
  // Anything else, such as a preferred share or a warrant, is left for you to decide.
  if (!company && type !== 'CS' && type !== 'ADRC') return {};
  if (details?.sic === REIT_SIC || company?.sector === 'REAL ESTATE') return { stock: true, category: 'reit' };
  const abroad = type === 'ADRC' || (company?.country !== undefined && company.country !== 'USA');
  return { stock: true, category: abroad ? 'intl' : 'us' };
}
