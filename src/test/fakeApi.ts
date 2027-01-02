// Pretend answers from Alpha Vantage and Massive.
import { vi } from 'vitest';
import { daysAgo } from './render';

interface Options {
  /** Alpha Vantage answers that its daily limit is reached. */
  limited?: boolean;
  /** Alpha Vantage cannot be reached. */
  offline?: boolean;
  /** Symbols neither service knows. */
  unknown?: string[];
}

function alphaAnswer(fn: string, symbol: string) {
  switch (fn) {
    case 'GLOBAL_QUOTE':
      return { 'Global Quote': { '05. price': '50', '07. latest trading day': daysAgo(1) } };
    case 'DIVIDENDS':
      return { data: [{ ex_dividend_date: daysAgo(30), payment_date: daysAgo(20), amount: '1.5' }] };
    case 'SPLITS':
      return { data: [] };
    case 'ETF_PROFILE':
      return {
        net_expense_ratio: '0.001',
        sectors: [{ sector: 'ENERGY', weight: '1' }],
        holdings: [{ symbol: 'XOM', weight: '0.5', description: 'EXXON' }],
      };
    case 'OVERVIEW':
      return { Symbol: symbol, EPS: '4', DividendPerShare: '1', Sector: 'ENERGY' };
    default:
      return { 'Monthly Adjusted Time Series': { [daysAgo(30)]: { '5. adjusted close': '40' } } };
  }
}

/** Replaces fetch, and returns the requests made as "service:what:symbols". Waits between requests are cut short. */
export function fakeApi({ limited, offline, unknown = [] }: Options = {}) {
  const calls: string[] = [];
  const wait = globalThis.setTimeout;
  // Only the lookups' own pauses; the testing library's time limits are left alone.
  vi.stubGlobal('setTimeout', (fn: () => void, ms = 0, ...args: []) => wait(fn, ms === 1500 || ms === 3000 || ms > 30_000 ? 1 : ms, ...args));
  vi.stubGlobal('fetch', async (input: unknown) => {
    const url = new URL(String(input));
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.host.includes('alphavantage')) {
      const fn = url.searchParams.get('function')!;
      const symbol = url.searchParams.get('symbol')!;
      calls.push(`alpha:${fn}:${symbol}`);
      if (offline) throw new TypeError('offline');
      if (limited) return json({ Information: 'You have reached the 25 requests per day rate limit.' });
      return json(unknown.includes(symbol) ? {} : alphaAnswer(fn, symbol));
    }
    if (url.pathname.includes('/reference/tickers/')) {
      const symbol = url.pathname.split('/').pop()!;
      calls.push(`massive:ticker:${symbol}`);
      return unknown.includes(symbol) ? new Response('{}', { status: 404 }) : json({ results: { type: 'ADRC', name: symbol } });
    }
    if (url.pathname.includes('/grouped/')) {
      calls.push('massive:closes');
      const known = 'VTI SCHD VYM DGRO XOM KO SPY AAA BBB'.split(' ').filter((s) => !unknown.includes(s));
      return json({ results: known.map((T) => ({ T, c: 50 })) });
    }
    if (url.pathname.includes('/dividends')) {
      const symbols = url.searchParams.get('ticker.any_of')!.split(',');
      calls.push(`massive:dividends:${symbols.join(',')}`);
      return json({ results: symbols.map((ticker) => ({ ticker, ex_dividend_date: daysAgo(30), cash_amount: 1.5 })) });
    }
    const symbol = url.pathname.split('/')[4];
    calls.push(`massive:weeks:${symbol}`);
    return json({ results: Array.from({ length: 60 }, (_, i) => ({ t: Date.now() - (60 - i) * 7 * 86_400_000, c: 50 + (i % 3) })) });
  });
  return calls;
}
