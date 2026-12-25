// Payout ratio: the share of a company's earnings it hands out as dividends.
import { readOverview, type Earnings } from './alphaVantage';
import { isFresh, requester, type MarketCache, type MarketEntry } from './market';

export const EARNINGS_TTL_HOURS = 24 * 30;

export const needsEarnings = (e: MarketEntry | undefined, now = new Date()) =>
  !isFresh(e?.earningsFetchedAt, EARNINGS_TTL_HOURS, now);

export type Payout =
  | { kind: 'ratio'; ratio: number }
  /** Paying a dividend while losing money. */
  | { kind: 'loss' };

/** Undefined without figures, or when nothing is paid. */
export function payout(earnings: Earnings | null | undefined): Payout | undefined {
  const { eps, dividend } = earnings ?? {};
  if (eps === undefined || !dividend || dividend < 0) return undefined;
  return eps > 0 ? { kind: 'ratio', ratio: dividend / eps } : { kind: 'loss' };
}

/** Property trusts pay from cash flow, so earnings per share makes them look stretched. */
export const isPropertyTrust = (e: Earnings | null | undefined) => e?.sector === 'REAL ESTATE';

/** One request per symbol, reporting after each answer so nothing paid for is lost. */
export async function lookupEarnings(
  symbols: string[],
  apiKey: string,
  cache: MarketCache,
  onUpdate: (cache: MarketCache, symbol: string) => void,
  options: Parameters<typeof requester>[1] = {},
) {
  const { call, spent } = requester(apiKey, options);
  let current = cache;
  for (const symbol of symbols) {
    if (spent()) break;
    const patch: MarketEntry = {
      earnings: readOverview(await call('OVERVIEW', symbol)) ?? null,
      earningsFetchedAt: new Date().toISOString(),
    };
    current = { ...current, [symbol]: { ...current[symbol], ...patch } };
    onUpdate(current, symbol);
  }
}
