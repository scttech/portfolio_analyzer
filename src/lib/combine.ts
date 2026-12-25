import { addHoldings, summarize } from './portfolio';
import type { Holding, Portfolio } from './types';

export const ALL_ID = 'all-accounts';

/** The figure to use when accounts disagree: a typed one, else the most recently dated. */
function best(lots: Holding[], value: 'price' | 'annualDividend') {
  const manual = value === 'price' ? 'priceManual' : 'dividendManual';
  const asOf = value === 'price' ? 'priceAsOf' : 'dividendAsOf';
  const known = lots.filter((h) => h[value] !== undefined);
  const rank = (h: Holding) => `${h[manual] ? 1 : 0}${h[asOf] ?? ''}`;
  return known.sort((a, b) => rank(a).localeCompare(rank(b))).at(-1);
}

/**
 * The current portfolios seen as one, or nothing when there are not two to add up.
 * It is worked out from them each time and never saved.
 */
export function combine(portfolios: Portfolio[]) {
  const current = portfolios.filter((p) => p.kind === 'current' && p.holdings.length);
  if (current.length < 2) return undefined;

  const lots = current.flatMap((p) => p.holdings);
  const holdings = addHoldings([], lots).map((h) => {
    const same = lots.filter((x) => x.symbol === h.symbol);
    const price = best(same, 'price');
    const dividend = best(same, 'annualDividend');
    return {
      ...h,
      price: h.cash ? 1 : price?.price,
      priceManual: price?.priceManual,
      priceAsOf: price?.priceAsOf,
      annualDividend: dividend?.annualDividend,
      dividendManual: dividend?.dividendManual,
      dividendAsOf: dividend?.dividendAsOf,
    };
  });

  // Each account is valued with the same figures, so the parts add up to the whole.
  const bySymbol = new Map(holdings.map((h) => [h.symbol, h]));
  const accounts = current.map((p) => {
    const unified = p.holdings.map((h) => {
      const { price, annualDividend } = bySymbol.get(h.symbol)!;
      return { ...h, price, annualDividend };
    });
    return { id: p.id, name: p.name, account: p.account, ...summarize(unified) };
  });

  const types = new Set(current.map((p) => p.account));
  const portfolio: Portfolio = {
    id: ALL_ID,
    name: 'All accounts',
    kind: 'current',
    // A tax type only when every account shares it.
    account: types.size === 1 ? current[0].account : undefined,
    holdings,
    updatedAt: current.map((p) => p.updatedAt).sort().at(-1)!,
  };
  /** Which accounts hold each symbol. */
  const heldIn = (symbol: string) => current.filter((p) => p.holdings.some((h) => h.symbol === symbol)).map((p) => p.name);
  return { portfolio, accounts, heldIn };
}

export type Combined = NonNullable<ReturnType<typeof combine>>;
