import { isAccountType } from './accounts';
import { CATEGORY_KEYS } from './categories';
import { newPortfolio } from './portfolio';
import { SECTOR_CHOICES } from './sectors';
import type { AppData, Holding, Portfolio, Snapshot } from './types';

// Prefixed because every project site under one github.io account shares local storage.
export const STORAGE_KEY = 'portfolio-analyzer:data';
export const CORRUPT_KEY = 'portfolio-analyzer:unreadable';

export const emptyData = (): AppData => ({ version: 1, portfolios: [newPortfolio('My portfolio', 'current')] });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const optionalString = (v: unknown) => v === undefined || typeof v === 'string';
const optionalBoolean = (v: unknown) => v === undefined || typeof v === 'boolean';
const optionalNumber = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0);

function isHolding(v: unknown): v is Holding {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.symbol === 'string' &&
    typeof v.shares === 'number' &&
    Number.isFinite(v.shares) &&
    v.shares >= 0 &&
    (v.name === undefined || typeof v.name === 'string') &&
    optionalNumber(v.price) &&
    optionalNumber(v.costPerShare) &&
    optionalNumber(v.annualDividend) &&
    optionalBoolean(v.cash) &&
    optionalBoolean(v.stock) &&
    optionalBoolean(v.foundStock) &&
    (v.sector === undefined || SECTOR_CHOICES.some((s) => s === v.sector)) &&
    (v.found === undefined || CATEGORY_KEYS.some((k) => k === v.found)) &&
    optionalNumber(v.targetAmount) &&
    (v.category === undefined || CATEGORY_KEYS.some((k) => k === v.category)) &&
    optionalBoolean(v.priceManual) &&
    optionalBoolean(v.dividendManual) &&
    optionalString(v.priceAsOf) &&
    optionalString(v.dividendAsOf)
  );
}

function isPortfolio(v: unknown): v is Portfolio {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    (v.kind === 'current' || v.kind === 'potential') &&
    typeof v.updatedAt === 'string' &&
    (v.account === undefined || isAccountType(v.account)) &&
    Array.isArray(v.holdings) &&
    v.holdings.every(isHolding)
  );
}

const isSnapshot = (v: unknown): v is Snapshot =>
  isObject(v) &&
  typeof v.date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v.date) &&
  typeof v.value === 'number' &&
  optionalNumber(v.unpriced) &&
  Array.isArray(v.holdings) &&
  v.holdings.every(
    (h) => Array.isArray(h) && typeof h[0] === 'string' && typeof h[1] === 'number' && (h[2] === null || typeof h[2] === 'number'),
  );

/** Damaged history is dropped rather than costing you the holdings. */
const withHistory = (p: Portfolio): Portfolio =>
  p.history === undefined ? p : { ...p, history: Array.isArray(p.history) ? p.history.filter(isSnapshot) : undefined };

/** Throws with a readable message if the text is not a valid backup. */
export function parseData(text: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  if (!isObject(raw) || raw.version !== 1 || !Array.isArray(raw.portfolios) || !raw.portfolios.every(isPortfolio)) {
    throw new Error('This is not a Portfolio Analyzer backup, or it is damaged.');
  }
  const profile = isObject(raw.profile) ? (raw.profile as AppData['profile']) : undefined;
  return { version: 1, portfolios: raw.portfolios.map(withHistory), profile };
}

export function loadData(): { data: AppData; warning?: string } {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text === null) return { data: emptyData() };
    try {
      return { data: parseData(text) };
    } catch {
      // Set the unreadable copy aside before anything overwrites it.
      localStorage.setItem(CORRUPT_KEY, text);
      return {
        data: emptyData(),
        warning: `Saved data could not be read. A copy is kept in local storage under "${CORRUPT_KEY}".`,
      };
    }
  } catch {
    return { data: emptyData(), warning: 'This browser is blocking local storage, so changes will not be saved.' };
  }
}

export function saveData(data: AppData): string | undefined {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return undefined;
  } catch {
    return 'Could not save to local storage. Download a backup so you do not lose your changes.';
  }
}
