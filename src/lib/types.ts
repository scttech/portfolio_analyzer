import type { AccountType } from './accounts';
import type { Profile } from './allocation';
import type { Category } from './categories';

export interface Holding {
  id: string;
  symbol: string;
  name?: string;
  shares: number;
  /** Chosen by the user; common funds are recognized without it. */
  category?: Category;
  /** Set when the user says whether this is an individual stock. */
  stock?: boolean;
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

export type PortfolioKind = 'current' | 'potential';

export interface Portfolio {
  id: string;
  name: string;
  kind: PortfolioKind;
  /** How it is taxed; unset until the user says. */
  account?: AccountType;
  holdings: Holding[];
  updatedAt: string;
}

export interface AppData {
  version: 1;
  portfolios: Portfolio[];
  profile?: Profile;
}
