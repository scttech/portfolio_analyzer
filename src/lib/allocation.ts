import { CATEGORY_KEYS, categoryOf, type Category, type NoCategory, type Provider } from './categories';
import type { ProjectionSettings } from './projection';
import type { Holding } from './types';

export const GOALS = {
  income: 'Dividend income',
  growth: 'Long-term growth',
  balanced: 'A balance of both',
  preserve: 'Protecting what I have',
} as const;
export const HORIZONS = { short: 'Under 3 years', medium: '3 to 7 years', long: '7 to 15 years', veryLong: 'Over 15 years' } as const;
export const RISKS = { low: 'Sell some or all', medium: 'Hold and wait', high: 'Buy more' } as const;
export const ACCOUNTS = { taxable: 'Taxable brokerage', sheltered: 'IRA, 401(k) or Roth', mixed: 'Both' } as const;

export interface Profile {
  goal?: keyof typeof GOALS;
  horizon?: keyof typeof HORIZONS;
  risk?: keyof typeof RISKS;
  account?: keyof typeof ACCOUNTS;
  emergencyFund?: 'yes' | 'no';
  monthly?: number;
  lumpSum?: number;
  incomeTarget?: number;
  projection?: ProjectionSettings;
  provider?: Provider;
  /** What holdings with no category count as. */
  noCategory?: NoCategory;
  /** Percent of stock money in one sector at which it is pointed out. */
  sectorLimit?: number;
  /** Percent two funds share at which they are called duplicates. */
  overlapLimit?: number;
  approach?: 'replace' | 'swap';
  /** Example fund chosen per category. */
  picks?: Partial<Record<Category, string>>;
  /** 'own' steers by the percentages in target instead of the suggestion. */
  targetSource?: 'suggested' | 'own';
  /** Kept when switching back to the suggestion. */
  target?: Partial<Mix>;
}

export type Mix = Record<Category, number>;

const STOCK_SHARE = {
  short: { low: 10, medium: 20, high: 30 },
  medium: { low: 30, medium: 45, high: 60 },
  long: { low: 50, medium: 70, high: 80 },
  veryLong: { low: 60, medium: 80, high: 90 },
} as const;

/** How the stock portion is divided for each goal. */
const STOCK_SPLIT = {
  income: { us: 0.2, dividend: 0.5, intl: 0.2, reit: 0.1 },
  growth: { us: 0.65, dividend: 0.05, intl: 0.3, reit: 0 },
  balanced: { us: 0.45, dividend: 0.25, intl: 0.25, reit: 0.05 },
  preserve: { us: 0.4, dividend: 0.4, intl: 0.2, reit: 0 },
} as const;

/** Whole percentages that still add to 100. */
export function roundTo100(mix: Mix): Mix {
  const out = { ...mix };
  for (const k of CATEGORY_KEYS) out[k] = Math.floor(mix[k]);
  let left = 100 - CATEGORY_KEYS.reduce((s, k) => s + out[k], 0);
  for (const k of [...CATEGORY_KEYS].sort((a, b) => (mix[b] % 1) - (mix[a] % 1))) {
    if (left-- > 0) out[k]++;
  }
  return out;
}

export function suggest(p: Profile): { mix: Mix; reasons: string[] } | undefined {
  const { goal, horizon, risk } = p;
  if (!goal || !horizon || !risk) return undefined;

  let stocks: number = STOCK_SHARE[horizon][risk];
  const reasons = [
    `${stocks}% in stocks and real estate, based on a time frame of ${HORIZONS[horizon].toLowerCase()} and your answer about a 30% drop ("${RISKS[risk].toLowerCase()}").`,
  ];
  if (goal === 'preserve' && stocks > 40) {
    stocks = 40;
    reasons.push('Held to 40% because your goal is protecting what you have.');
  }
  const rest = 100 - stocks;
  const cash = horizon === 'short' ? rest / 2 : Math.min(5, rest);
  reasons.push(
    horizon === 'short'
      ? 'Half of the remainder is cash, since you may need the money soon and there is little time to recover a loss.'
      : 'The remainder is mostly bonds, with a little cash, to soften falls in the stock market.',
  );
  if (goal === 'income') {
    reasons.push(
      'Half of the stock portion goes to dividend funds. The broad and international funds add diversification, so income does not rest on a few companies.',
    );
  } else if (goal === 'growth') {
    reasons.push('Stocks lean to broad funds, which have historically grown more than high-dividend ones reliably would.');
  }
  if (p.account !== 'sheltered' && (goal === 'income' || rest > 20)) {
    reasons.push(
      'In a taxable account, bond interest and most real estate dividends are taxed as ordinary income. Holding them in a retirement account, if you have one, can help.',
    );
  }
  if (p.emergencyFund === 'no') {
    reasons.push('Before investing more, consider setting aside a few months of expenses in cash.');
  }

  const split = STOCK_SPLIT[goal];
  const mix = roundTo100({
    us: stocks * split.us,
    dividend: stocks * split.dividend,
    intl: stocks * split.intl,
    reit: stocks * split.reit,
    bonds: rest - cash,
    cash,
  });
  return { mix, reasons };
}

/** The user's own percentages, with blanks as zero. */
export function ownMix(p: Profile) {
  const mix = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, Math.max(Number(p.target?.[k]) || 0, 0)])) as Mix;
  return { mix, total: CATEGORY_KEYS.reduce((s, k) => s + mix[k], 0) };
}

/** The mix to steer toward: the user's own if chosen, else the suggestion. */
export function targetMix(p: Profile): { mix: Mix; own: boolean; reasons: string[] } | undefined {
  if (p.targetSource === 'own') {
    const { mix, total } = ownMix(p);
    // An unfinished target is not replaced by the suggestion behind the user's back.
    return total === 100 ? { mix, own: true, reasons: [] } : undefined;
  }
  const s = suggest(p);
  return s && { ...s, own: false };
}

export function currentMix(holdings: Holding[]) {
  const values = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0])) as Mix;
  let total = 0;
  let unassigned = 0;
  let unpriced = 0;
  for (const h of holdings) {
    if (h.price === undefined) {
      unpriced++;
      continue;
    }
    const value = h.shares * h.price;
    const category = categoryOf(h);
    if (!category) unassigned += value;
    else {
      values[category] += value;
      total += value;
    }
  }
  return { values, total, unassigned, unpriced };
}

/** Splits new money among categories below target, without selling anything. */
export function deposit(amount: number, values: Mix, mix: Mix): Mix {
  const after = CATEGORY_KEYS.reduce((s, k) => s + values[k], 0) + amount;
  const gaps = CATEGORY_KEYS.map((k) => Math.max((after * mix[k]) / 100 - values[k], 0));
  const totalGap = gaps.reduce((s, g) => s + g, 0);
  return Object.fromEntries(
    CATEGORY_KEYS.map((k, i) => [k, totalGap > 0 ? (amount * gaps[i]) / totalGap : 0]),
  ) as Mix;
}

/** Amount needed to pay a monthly income at a given yield (%). */
export const capitalFor = (monthlyIncome: number, yieldPct: number) =>
  yieldPct > 0 ? (monthlyIncome * 12) / (yieldPct / 100) : undefined;

export const blendedYield = (mix: Mix, yields: Mix) =>
  CATEGORY_KEYS.reduce((s, k) => s + (mix[k] / 100) * yields[k], 0);
