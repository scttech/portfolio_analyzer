import { deposit, type Mix } from './allocation';
import { trailingAnnual } from './alphaVantage';
import { ASSUMED_YIELD, CATEGORY_KEYS, categoryOf, examplesFor, type Category, type Provider } from './categories';
import { isMoneyMarket } from './cash';
import { isStock } from './funds';
import { paymentsOf, type MarketCache } from './market';
import { newId } from './portfolio';
import type { Holding } from './types';

/** Price and yield for a symbol, from your holdings or a saved lookup. */
export function known(symbol: string, holdings: Holding[], cache: MarketCache) {
  const held = holdings.filter((h) => h.symbol === symbol);
  const price = held.find((h) => h.price !== undefined)?.price ?? cache[symbol]?.price;
  const payments = paymentsOf(cache[symbol]);
  const annual =
    held.find((h) => h.annualDividend !== undefined)?.annualDividend ?? (payments ? trailingAnnual(payments) : undefined);
  const yieldPct = price && annual !== undefined ? (annual / price) * 100 : undefined;
  return { price: price ?? (isMoneyMarket(symbol) ? 1 : undefined), yieldPct };
}

/**
 * What can be bought in a category: your funds first, largest first, then
 * examples, then your own stocks. Stocks come last so none is picked for you.
 */
export function candidates(category: Category, holdings: Holding[], provider: Provider = 'any') {
  const mine = holdings
    .filter((h) => categoryOf(h) === category && h.price !== undefined)
    .sort((a, b) => b.shares * b.price! - a.shares * a.price!);
  const owned = [...new Set(mine.filter((h) => !isStock(h)).map((h) => h.symbol))];
  const stocks = [...new Set(mine.filter(isStock).map((h) => h.symbol))];
  return { owned, stocks, all: [...new Set([...owned, ...examplesFor(category, provider), ...stocks])] };
}

export interface Fund {
  symbol: string;
  price?: number;
  yieldPct?: number;
}

export interface Purchase {
  symbol: string;
  category: Category;
  amount: number;
  price?: number;
  shares?: number;
  yearlyIncome: number;
  /** The yield is a rough assumption because none is known. */
  assumed: boolean;
}

export type Aim = 'mix' | 'income';

/**
 * Splits new money into purchases. "mix" fills the categories furthest below
 * target; "income" starts from that split and shifts it toward the higher
 * yields, so it never earns less and still buys only what is under target.
 */
export function purchases(
  amount: number,
  values: Mix,
  mix: Mix,
  funds: Record<Category, Fund>,
  { aim = 'mix' as Aim, wholeShares = false } = {},
) {
  const yieldOf = (k: Category) => funds[k].yieldPct ?? ASSUMED_YIELD[k];
  let split = deposit(amount, values, mix);
  if (aim === 'income') {
    const weights = CATEGORY_KEYS.map((k) => split[k] * yieldOf(k) ** 2);
    const total = weights.reduce((s, w) => s + w, 0);
    if (total) split = Object.fromEntries(CATEGORY_KEYS.map((k, i) => [k, (amount * weights[i]) / total])) as Mix;
  }

  // Tiny slivers are not worth a trade, so their money goes to the others.
  const kept = CATEGORY_KEYS.filter((k) => split[k] >= amount * 0.02);
  const keptTotal = kept.reduce((s, k) => s + split[k], 0);
  const list = kept.flatMap((k): Purchase[] => {
    const { symbol, price, yieldPct } = funds[k];
    let spend = Math.floor((amount * split[k] * 100) / keptTotal + 1e-6) / 100;
    let shares = price ? spend / price : undefined;
    // Cash is bought by the dollar, so it is never rounded to shares.
    if (wholeShares && price && k !== 'cash') {
      shares = Math.floor(spend / price);
      spend = shares * price;
    }
    if (!(spend > 0)) return [];
    return [{ symbol, category: k, amount: spend, price, shares, yearlyIncome: (spend * yieldOf(k)) / 100, assumed: yieldPct === undefined }];
  });
  list.sort((a, b) => b.amount - a.amount);
  return { list, leftover: Math.max(amount - list.reduce((s, p) => s + p.amount, 0), 0) };
}

/** A copy of the holdings with the purchases added. */
export function applyPurchases(holdings: Holding[], bought: Purchase[]): Holding[] {
  const next = holdings.map((h) => ({ ...h }));
  for (const p of bought) {
    const cash = isMoneyMarket(p.symbol);
    const held = next.find((h) => h.symbol === p.symbol);
    const price = held?.price ?? p.price;
    if (!held) {
      next.push({
        id: newId(),
        symbol: p.symbol,
        category: p.category,
        price,
        // Without a price the share count waits for a lookup.
        ...(price ? { shares: Number((p.amount / price).toFixed(3)) } : { shares: 0, targetAmount: p.amount }),
        ...(cash && { cash }),
      });
    } else {
      if (held.targetAmount !== undefined) held.targetAmount += p.amount;
      if (price) held.shares = Number((held.shares + p.amount / price).toFixed(3));
    }
  }
  return next;
}
