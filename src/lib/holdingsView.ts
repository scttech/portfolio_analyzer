import { CATEGORY_KEYS, categoryOf, type Category } from './categories';
import type { Holding } from './types';

export type SortKey = 'symbol' | 'shares' | 'price' | 'costPerShare' | 'annualDividend' | 'value' | 'income';
export interface Sort {
  key: SortKey;
  descending: boolean;
}

export interface Filter {
  /** Matches symbol or name. */
  text: string;
  category: Category | 'none' | '';
  missing: 'price' | 'dividend' | '';
}

export const NO_FILTER: Filter = { text: '', category: '', missing: '' };

const times = (a: number, b: number | undefined) => (b === undefined ? undefined : a * b);

function sortValue(h: Holding, key: SortKey): number | string | undefined {
  if (key === 'value') return times(h.shares, h.price);
  if (key === 'income') return times(h.shares, h.annualDividend);
  return h[key];
}

export function filterHoldings(holdings: Holding[], f: Filter) {
  const text = f.text.trim().toLowerCase();
  return holdings.filter(
    (h) =>
      (!text || h.symbol.toLowerCase().includes(text) || (h.name ?? '').toLowerCase().includes(text)) &&
      (!f.category || (categoryOf(h) ?? 'none') === f.category) &&
      (f.missing !== 'price' || h.price === undefined) &&
      (f.missing !== 'dividend' || h.annualDividend === undefined),
  );
}

/** Blank values go last whichever way the column is sorted. No sort keeps the saved order. */
export function sortHoldings(holdings: Holding[], sort: Sort | undefined) {
  if (!sort) return holdings;
  const direction = sort.descending ? -1 : 1;
  return [...holdings].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
    const order = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y);
    return order * direction || a.symbol.localeCompare(b.symbol);
  });
}

/** Categories present in the list, for the filter menu. */
export function categoriesIn(holdings: Holding[]) {
  const found = new Set(holdings.map((h) => categoryOf(h) ?? 'none'));
  return [...CATEGORY_KEYS, 'none' as const].filter((k) => found.has(k));
}
