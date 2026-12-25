import Papa from 'papaparse';
import { CATEGORIES, categoryOf } from './categories';
import type { Holding, Portfolio } from './types';

const round = (n: number | undefined, places = 2) => (n === undefined ? '' : Number(n.toFixed(places)));

function row(h: Holding) {
  const value = h.price === undefined || !h.shares ? undefined : h.shares * h.price;
  return [
    h.symbol,
    h.name ?? '',
    categoryOf(h) ? CATEGORIES[categoryOf(h)!] : '',
    // Blank until a planned holding has a price to size it with.
    h.targetAmount !== undefined && h.price === undefined ? '' : round(h.shares, 3),
    round(h.price, 4),
    round(value),
    round(h.targetAmount),
    round(h.annualDividend, 6),
    round(h.annualDividend === undefined || !h.shares ? undefined : h.shares * h.annualDividend),
  ];
}

/** Column names are ones the import recognizes, so the file can be read back. */
export function portfolioCsv(p: Portfolio) {
  return Papa.unparse(
    {
      fields: [
        'Symbol',
        'Description',
        'Category',
        'Quantity',
        'Last Price',
        'Current Value',
        'Planned Amount',
        'Annual Dividend Per Share',
        'Estimated Annual Income',
      ],
      data: [...p.holdings.map(row), ['Not financial advice. For illustration only; figures may be out of date.']],
    },
    // Stops a spreadsheet from running text that looks like a formula.
    { escapeFormulae: true },
  );
}

export const csvFilename = (name: string, today: string) =>
  `${name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'portfolio'}-${today}.csv`;
