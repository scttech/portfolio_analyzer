import type { AccountType } from './accounts';
import type { Profile } from './allocation';
import type { Category } from './categories';
import type { SectorChoice } from './sectors';

export interface Holding {
  id: string;
  symbol: string;
  name?: string;
  shares: number;
  /** Chosen by the user; common funds are recognized without it. */
  category?: Category;
  /** Set when the user says whether this is an individual stock. */
  stock?: boolean;
  /** The same two answers as found by a lookup; yours come first. */
  found?: Category;
  foundStock?: boolean;
  /** The market sector, when you say; it beats what the lookups give. */
  sector?: SectorChoice;
  /** Dollars planned for this holding; shares follow the price. */
  targetAmount?: number;
  /** Money market cash: shares is the dollar amount and price is always 1. */
  cash?: boolean;
  /** Price per share, as entered or imported. */
  price?: number;
  /** Average cost per share. */
  costPerShare?: number;
  /** Annual dividend per share. */
  annualDividend?: number;
  /** Set when the user typed the value, so lookups leave it alone. */
  priceManual?: boolean;
  dividendManual?: boolean;
  /** Set when the value came from a lookup. */
  priceAsOf?: string;
  dividendAsOf?: string;
}

/** What a portfolio held on one day. */
export interface Snapshot {
  date: string;
  value: number;
  /** Holdings left out of the value for lack of a price. */
  unpriced?: number;
  /** Symbol, shares and yearly dividend a share, null when unknown. */
  holdings: [symbol: string, shares: number, annualDividend: number | null][];
}

export type PortfolioKind = 'current' | 'potential';

export interface Portfolio {
  id: string;
  name: string;
  kind: PortfolioKind;
  /** How it is taxed; unset until the user says. */
  account?: AccountType;
  holdings: Holding[];
  updatedAt: string;
  /** One entry a month, oldest first. Kept for current portfolios. */
  history?: Snapshot[];
}

export interface AppData {
  version: 1;
  portfolios: Portfolio[];
  profile?: Profile;
}
