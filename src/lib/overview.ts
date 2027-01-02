import { percent } from '../format';
import { currentMix, ownMix, targetMix, type Profile } from './allocation';
import { CATEGORIES, CATEGORY_KEYS } from './categories';
import { concentration } from './concentration';
import { dividendRecord } from './dividendGrowth';
import { isStock } from './funds';
import { heavySector, sectorAllocation } from './sectors';
import { safety } from './safety';
import { duplicateOverlap, duplicates, exposure, fees, positions } from './lookThrough';
import type { MarketCache } from './market';
import { summarize } from './portfolio';
import { MARKET, portfolioRisk } from './portfolioRisk';
import type { Holding } from './types';

export const LIMITS = {
  /** Points a category may sit from its target. */
  drift: 10,
  expenseRatio: 0.005,
  oneCompany: 0.1,
  /** Share of dividend income from a single stock. */
  oneStockIncome: 0.2,
  /** Yearly swing as a multiple of the whole market's. */
  swing: 1,
  /** The same, when your answers call for caution. */
  cautiousSwing: 0.6,
  /** Share of the portfolio that needs history before all can be called well. */
  covered: 0.9,
};

/** "unknown" means there is not enough data to say all is well. */
export type Status = 'attention' | 'ok' | 'unknown';

export interface Check {
  title: string;
  status: Status;
  detail: string;
  /** Tab with the full picture. */
  tab: 'dividends' | 'exposure' | 'risk' | 'add' | 'plan' | 'portfolio' | 'sources';
}

const whole = (n: number) => percent(n, 0);
const list = (items: string[], most = 5) =>
  items.length > most ? `${items.slice(0, most).join(', ')} and ${items.length - most} more` : items.join(', ');

/** Nothing found is only good news if everything was looked at. */
const nothingFound = (checked: number, of: number, what: string, fine: string): Pick<Check, 'status' | 'detail'> =>
  checked >= of
    ? { status: 'ok', detail: fine }
    : { status: 'unknown', detail: checked ? `${fine} Only ${checked} of ${of} ${what} checked.` : `No ${what} checked yet.` };

/** The safety signals from the Dividends tab, warnings first. */
function dividendCheck(holdings: Holding[], cache: MarketCache, now: Date): Check | undefined {
  const bySymbol = new Map(holdings.filter((h) => !h.cash).map((h) => [h.symbol, h]));
  if (!bySymbol.size) return undefined;

  const warnings: string[] = [];
  const watch: string[] = [];
  let judged = 0;
  let noPayout = 0;
  for (const [symbol, h] of bySymbol) {
    const entry = cache[symbol];
    const result = safety(entry, h.price, now);
    if (result?.level === 'warning') warnings.push(symbol);
    if (result?.level === 'watch') watch.push(symbol);
    // Having no dividend to judge counts as looked at; a short history does not.
    if (result ? result.level !== 'unknown' : dividendRecord(entry, now)) judged++;
    if (isStock(h) && h.annualDividend !== 0 && entry?.earnings === undefined) noPayout++;
  }

  const found = [
    warnings.length ? `Warning signs: ${list(warnings)}.` : '',
    watch.length ? `Worth a look: ${list(watch)}.` : '',
  ].filter(Boolean);
  const gaps = [
    judged < bySymbol.size ? `Only ${judged} of ${bySymbol.size} holdings have enough history to judge.` : '',
    noPayout ? `Payout ratios not fetched for ${noPayout} ${noPayout === 1 ? 'stock' : 'stocks'}.` : '',
  ].filter(Boolean);
  return {
    title: 'Dividend safety',
    tab: 'dividends',
    status: found.length ? 'attention' : gaps.length ? 'unknown' : 'ok',
    detail: [...(found.length ? found : ['No warning signs found.']), ...gaps].join(' '),
  };
}

/** Stocks only: a fund's payout already comes from many companies. */
function incomeCheck(holdings: Holding[]): Check | undefined {
  const { sources, unknown } = concentration(holdings);
  if (!sources.length) return undefined;
  const base = { title: 'Income concentration', tab: 'sources' } as const;
  const heavy = sources.filter((s) => !s.holding.cash && isStock(s.holding) && s.share >= LIMITS.oneStockIncome);
  const gap = unknown.length
    ? ` ${unknown.length} ${unknown.length === 1 ? 'holding has' : 'holdings have'} no dividend figure.`
    : '';
  if (heavy.length) {
    const words = heavy.map((s) => `${s.symbol} (${whole(s.share)})`);
    return { ...base, status: 'attention', detail: `Much of your dividend income rests on one stock: ${list(words)}.${gap}` };
  }
  return {
    ...base,
    status: unknown.length ? 'unknown' : 'ok',
    detail: `No single stock provides ${whole(LIMITS.oneStockIncome)} or more of your dividend income.${gap}`,
  };
}

function sectorCheck(holdings: Holding[], profile: Profile, cache: MarketCache): Check | undefined {
  const { shares, ranked, total, unknownShare, mixedShare } = sectorAllocation(holdings, cache);
  if (!total) return undefined;
  const base = { title: 'Sectors', tab: 'exposure' } as const;
  const gap = [
    unknownShare > 0.005 ? ` ${whole(unknownShare)} of your stock money has no sector yet.` : '',
    mixedShare > 0.005 ? ` ${whole(mixedShare)} is in mixed sector funds with no breakdown.` : '',
  ].join('');
  const limit = heavySector(profile.sectorLimit);
  const heavy = ranked.filter((s) => shares[s] >= limit);
  if (heavy.length) {
    const words = heavy.map((s) => `${s} ${whole(shares[s])}`);
    return { ...base, status: 'attention', detail: `A large part of your stock money is in one sector: ${list(words)}.${gap}` };
  }
  // With this much unplaced, a sector could be over the line without showing it.
  return {
    ...base,
    status: unknownShare + mixedShare > 0.1 ? 'unknown' : 'ok',
    detail: `No sector found at ${whole(limit)} or more of your stock money.${gap}`,
  };
}

function mixCheck(holdings: Holding[], profile: Profile): Check {
  const base = { title: 'Target mix', tab: 'add' } as const;
  const target = targetMix(profile);
  if (!target) {
    const detail =
      profile.targetSource === 'own'
        ? `Your own target adds to ${ownMix(profile).total}%, not 100%. Finish it on the Plan tab.`
        : 'Answer the questions or set your own target on the Plan tab.';
    return { ...base, tab: 'plan', status: 'unknown', detail };
  }
  const current = currentMix(holdings);
  if (!current.total) return { ...base, tab: 'plan', status: 'unknown', detail: 'No holdings with both a price and a category.' };
  const off = CATEGORY_KEYS.map((k) => ({ k, gap: (current.values[k] / current.total) * 100 - target.mix[k] }))
    .filter((x) => Math.abs(x.gap) >= LIMITS.drift)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  const left = current.unassigned > 0 || current.unpriced > 0 ? ' Holdings without a price or category are left out.' : '';
  if (off.length) {
    const words = off.map((x) => `${CATEGORIES[x.k]} ${Math.round(Math.abs(x.gap))} points ${x.gap > 0 ? 'over' : 'under'}`);
    return { ...base, status: 'attention', detail: `${list(words, 3)}.${left}` };
  }
  return { ...base, status: left ? 'unknown' : 'ok', detail: `Within ${LIMITS.drift} points of your ${target.own ? 'own target' : 'suggested mix'}.${left}` };
}

/** How much today's mix has swung, against the whole market and what you said you can bear. */
function riskCheck(holdings: Holding[], profile: Profile, cache: MarketCache): Check | undefined {
  const { list, result, covered } = portfolioRisk(holdings, cache);
  if (!list.some((p) => p.kind !== 'cash')) return undefined;
  const base = { title: 'Overall risk', tab: 'risk' } as const;
  if (!result) return { ...base, status: 'unknown', detail: 'No price history yet. Get it on the Risk tab.' };

  const why =
    profile.risk === 'low'
      ? 'you said a big fall would make you sell'
      : profile.horizon === 'short'
        ? 'you need the money soon'
        : profile.goal === 'preserve'
          ? 'your goal is protecting what you have'
          : undefined;
  const limit = why ? LIMITS.cautiousSwing : LIMITS.swing;
  const { swing, drop } = result.portfolio.stats;
  const high = swing > result.market.stats.swing * limit;
  const figures = `Yearly swing ${whole(swing)} against ${whole(result.market.stats.swing)} for ${MARKET}; worst drop ${whole(-drop)} over ${result.weeks.length} weeks.`;
  const verdict = high
    ? why
      ? ` That is more than ${whole(limit)} of the market's swing, and ${why}.`
      : ' That is more than the market as a whole.'
    : '';
  const partial = covered < LIMITS.covered ? ` Only ${whole(covered)} of the portfolio has enough history.` : '';
  return { ...base, status: high ? 'attention' : partial ? 'unknown' : 'ok', detail: figures + verdict + partial };
}

export function overview(holdings: Holding[], profile: Profile, cache: MarketCache, now = new Date()) {
  const summary = summarize(holdings);
  const { positions: held, unpriced } = positions(holdings, cache);
  const funds = held.filter((p) => p.kind === 'fund');
  const fee = fees(held);
  const looked = funds.filter((p) => p.profile?.holdings.length);
  const checks: Check[] = [];

  if (summary.missingPrice || summary.missingDividend) {
    checks.push({
      title: 'Missing figures',
      status: 'attention',
      detail: `Totals are incomplete: ${summary.missingPrice} without a price, ${summary.missingDividend} without a dividend.`,
      tab: 'portfolio',
    });
  }
  const dividends = dividendCheck(holdings, cache, now);
  if (dividends) checks.push(dividends);
  const income = incomeCheck(holdings);
  if (income) checks.push(income);
  const sectors = sectorCheck(holdings, profile, cache);
  if (sectors) checks.push(sectors);
  if (holdings.length) checks.push(mixCheck(holdings, profile));
  const risk = riskCheck(holdings, profile, cache);
  if (risk) checks.push(risk);

  // A single company, counting what sits inside funds.
  const seen = exposure(held);
  const top = seen.companies[0];
  if (top) {
    const share = seen.total ? top.total / seen.total : 0;
    checks.push({
      title: 'One company',
      tab: 'exposure',
      ...(share >= LIMITS.oneCompany
        ? { status: 'attention', detail: `${top.symbol} is at least ${whole(share)} of the portfolio.` }
        : nothingFound(looked.length, funds.length, 'funds', `No company found at ${whole(LIMITS.oneCompany)} or more.`)),
    });
  } else if (funds.length) {
    checks.push({ title: 'One company', tab: 'exposure', status: 'unknown', detail: 'No funds checked yet.' });
  }

  if (funds.length > 1) {
    const pairs = duplicates(held, duplicateOverlap(profile.overlapLimit)).map((p) => `${p.a.symbol} and ${p.b.symbol} (${whole(p.weight)})`);
    checks.push({
      title: 'Duplicate funds',
      tab: 'exposure',
      ...(pairs.length
        ? { status: 'attention', detail: `Largely the same: ${list(pairs, 3)}.` }
        : nothingFound(looked.length, funds.length, 'funds', 'No heavily overlapping pair found.')),
    });
  }
  if (funds.length) {
    const costly = fee.rows.filter((r) => r.ratio >= LIMITS.expenseRatio).map((r) => `${r.symbol} ${(r.ratio * 100).toFixed(2)}%`);
    const limit = `${(LIMITS.expenseRatio * 100).toFixed(2)}%`;
    checks.push({
      title: 'Fund fees',
      tab: 'exposure',
      ...(costly.length
        ? { status: 'attention', detail: `Charging ${limit} a year or more: ${list(costly)}.` }
        : nothingFound(fee.rows.length, funds.length, 'funds', `No fund found charging ${limit} or more.`)),
    });
  }

  const order: Record<Status, number> = { attention: 0, unknown: 1, ok: 2 };
  checks.sort((a, b) => order[a.status] - order[b.status]);
  return {
    summary,
    checks,
    fees: fee.rows.length ? { yearly: fee.cost, complete: fee.rows.length === funds.length } : undefined,
    unpriced,
  };
}
