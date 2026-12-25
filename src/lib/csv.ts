import Papa from 'papaparse';
import { cleanSymbol, isMoneyMarket } from './cash';
import { addHoldings, newId } from './portfolio';
import type { Holding } from './types';

export const FIELDS = [
  { key: 'symbol', label: 'Symbol', required: true, match: [/^(symbol|ticker)/i] },
  { key: 'shares', label: 'Shares', required: true, match: [/^(shares|quantity|qty)/i] },
  { key: 'currentValue', label: 'Current value (used for cash)', required: false, match: [/^(current|market) value/i] },
  { key: 'name', label: 'Name', required: false, match: [/^(description|name|security)/i] },
  { key: 'price', label: 'Price per share', required: false, match: [/^(last |current |share )?price$/i, /^last price/i] },
  { key: 'costPerShare', label: 'Average cost per share', required: false, match: [/average cost|avg\.? cost|cost.*share|cost.*basis.*share/i] },
  { key: 'costTotal', label: 'Total cost basis', required: false, match: [/^(total cost|cost basis( total)?$)/i] },
  { key: 'annualDividend', label: 'Annual dividend per share', required: false, match: [/annual dividend|dividend.*share|div\/share/i] },
  { key: 'annualIncome', label: 'Estimated annual income (total)', required: false, match: [/annual income/i] },
] as const;

export type FieldKey = (typeof FIELDS)[number]['key'];
/** Field -> column index. */
export type Mapping = Partial<Record<FieldKey, number>>;

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

export function parseCsv(text: string): CsvTable {
  const all = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data;
  // Brokers often put title lines above the real header row.
  const headerAt = all.findIndex((r) => r.some((c) => /^\s*(symbol|ticker)/i.test(c)));
  const start = Math.max(headerAt, 0);
  return { headers: (all[start] ?? []).map((h) => h.trim()), rows: all.slice(start + 1) };
}

const accountColumn = (table: CsvTable) => table.headers.findIndex((h) => /^account( name)?$/i.test(h));

/** The broker's accounts in the file, when there is a column naming them. */
export function accountsIn(table: CsvTable): string[] {
  const at = accountColumn(table);
  if (at < 0) return [];
  // Footer lines have no symbol, so their text is not an account.
  const symbolAt = table.headers.findIndex((h) => /^(symbol|ticker)/i.test(h));
  const names = table.rows.filter((r) => r[symbolAt]?.trim()).map((r) => r[at]?.trim() ?? '');
  return [...new Set(names.filter(Boolean))];
}

export function onlyAccount(table: CsvTable, name: string): CsvTable {
  const at = accountColumn(table);
  return { headers: table.headers, rows: table.rows.filter((r) => r[at]?.trim() === name) };
}

export function guessMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of FIELDS) {
    for (const pattern of field.match) {
      const i = headers.findIndex((h, idx) => !used.has(idx) && pattern.test(h));
      if (i >= 0) {
        mapping[field.key] = i;
        used.add(i);
        break;
      }
    }
  }
  return mapping;
}

/** Reads "$1,234.50" or "(12.00)"; returns undefined for blanks and "--". */
export function parseNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  let s = raw.trim().replace(/[$,\s]/g, '');
  const negative = /^\(.*\)$/.test(s);
  if (negative) s = s.slice(1, -1);
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
  return negative ? -Number(s) : Number(s);
}

export const SYMBOL_PATTERN = /^[A-Z][A-Z0-9]{0,9}([.\-/][A-Z0-9]{1,4})?$/;

export function toHoldings(table: CsvTable, mapping: Mapping) {
  const holdings: Holding[] = [];
  const skipped: { text: string; reason: string }[] = [];
  const cell = (row: string[], key: FieldKey) => {
    const i = mapping[key];
    return i === undefined ? undefined : row[i]?.trim();
  };
  const nonNegative = (n: number | undefined) => (n !== undefined && n >= 0 ? n : undefined);

  // Brokers report income for the whole position; holdings store it per share.
  const perShare = (row: string[], shares: number) => {
    const direct = nonNegative(parseNumber(cell(row, 'annualDividend')));
    const total = nonNegative(parseNumber(cell(row, 'annualIncome')));
    return direct ?? (total === undefined ? undefined : total / shares);
  };

  for (const row of table.rows) {
    const rawSymbol = cell(row, 'symbol') ?? '';
    const symbol = cleanSymbol(rawSymbol);
    const cash = isMoneyMarket(rawSymbol, cell(row, 'name'), parseNumber(cell(row, 'price')));
    // Cash rows often have a dollar value and no share count.
    const shares = parseNumber(cell(row, 'shares')) ?? (cash ? parseNumber(cell(row, 'currentValue')) : undefined);
    const text = row.filter(Boolean).join(', ').slice(0, 80);
    if (!SYMBOL_PATTERN.test(symbol)) {
      skipped.push({ text, reason: 'no ticker symbol (cash, total or footer line)' });
      continue;
    }
    if (shares === undefined || shares <= 0) {
      skipped.push({ text, reason: cash ? 'no positive cash amount' : 'no positive share count' });
      continue;
    }
    if (cash) {
      holdings.push({
        id: newId(),
        symbol,
        name: cell(row, 'name') || undefined,
        shares,
        cash,
        price: 1,
        annualDividend: perShare(row, shares),
      });
      continue;
    }
    const costTotal = nonNegative(parseNumber(cell(row, 'costTotal')));
    holdings.push({
      id: newId(),
      symbol,
      name: cell(row, 'name') || undefined,
      shares,
      price: nonNegative(parseNumber(cell(row, 'price'))),
      costPerShare:
        nonNegative(parseNumber(cell(row, 'costPerShare'))) ??
        (costTotal !== undefined ? costTotal / shares : undefined),
      annualDividend: perShare(row, shares),
    });
  }
  return { holdings: addHoldings([], holdings), skipped };
}
