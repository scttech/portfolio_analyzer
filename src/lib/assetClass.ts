import { categoryOf, type Category } from './categories';
import type { Holding } from './types';

/** The five classes brokerages such as Fidelity report in their asset mix. */
export const ASSET_CLASSES = {
  domestic: 'Domestic stock',
  foreign: 'Foreign stock',
  bonds: 'Bonds',
  short: 'Short term',
  other: 'Other',
} as const;

export type AssetClass = keyof typeof ASSET_CLASSES;
export const ASSET_CLASS_KEYS = Object.keys(ASSET_CLASSES) as AssetClass[];

/** Real estate funds hold US stocks, so they count as domestic stock. */
const FROM_CATEGORY: Record<Category, AssetClass> = {
  us: 'domestic',
  dividend: 'domestic',
  reit: 'domestic',
  intl: 'foreign',
  bonds: 'bonds',
  cash: 'short',
};

export const assetClassOf = (category: Category): AssetClass => FROM_CATEGORY[category];

/**
 * Dollars and percentages in each asset class. Each holding counts whole under its one category. Without
 * one a holding counts as Other,
 * listed in `uncategorized`. Holdings without a price are left out and counted
 * in `unpriced`.
 */
export function assetAllocation(holdings: Holding[]) {
  const values = Object.fromEntries(ASSET_CLASS_KEYS.map((k) => [k, 0])) as Record<AssetClass, number>;
  let total = 0;
  let unpriced = 0;
  const uncategorized: string[] = [];
  /** The holdings making up each class, largest first. */
  const parts = Object.fromEntries(ASSET_CLASS_KEYS.map((k) => [k, [] as { holding: Holding; value: number }[]])) as Record<
    AssetClass,
    { holding: Holding; value: number }[]
  >;
  for (const h of holdings) {
    if (h.price === undefined) {
      unpriced++;
      continue;
    }
    const value = h.shares * h.price;
    const category = categoryOf(h);
    const assetClass = category ? FROM_CATEGORY[category] : 'other';
    if (assetClass === 'other') uncategorized.push(h.symbol);
    values[assetClass] += value;
    if (value > 0) parts[assetClass].push({ holding: h, value });
    total += value;
  }
  for (const k of ASSET_CLASS_KEYS) parts[k].sort((a, b) => b.value - a.value);
  const percents = Object.fromEntries(ASSET_CLASS_KEYS.map((k) => [k, total > 0 ? (values[k] / total) * 100 : 0])) as Record<AssetClass, number>;
  return { values, parts, percents, total, unpriced, uncategorized };
}
