// @vitest-environment jsdom
// Payout ratios, What you own, Overview and Plan.
import { fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Profile } from '../lib/allocation';
import type { MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';
import { daysAgo, holding, pageText, saveCacheFixture, show } from '../test/render';
import Exposure from './Exposure';
import Overview from './Overview';
import PayoutRatios from './PayoutRatios';
import PlanView from './PlanView';

const now = () => new Date().toISOString();
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const rowHeaders = (table: HTMLElement) => within(table).getAllByRole('rowheader').map((c) => c.textContent);

describe('payout ratios', () => {
  const cache: MarketCache = {
    KO: { earnings: { eps: 4, dividend: 2, sector: 'CONSUMER DEFENSIVE' }, earningsFetchedAt: now() },
    LOSS: { earnings: { eps: -1, dividend: 1 }, earningsFetchedAt: now() },
    O: { earnings: { eps: 1, dividend: 3, sector: 'REAL ESTATE' }, earningsFetchedAt: now() },
    NONE: { earnings: null, earningsFetchedAt: now() },
  };
  const stocks = Object.keys(cache).map((symbol) => ({ symbol }));

  it('shows each ratio with the figures behind it', () => {
    show(<PayoutRatios stocks={stocks} cache={cache} onCache={() => {}} />);
    const row = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) }).textContent;
    expect(row('KO')).toBe('KO50%$4.00$2.00Consumer defensive');
    expect(row('LOSS')).toBe('LOSSLoss-$1.00$1.00—');
    expect(row('O')).toBe('O300%property trust$1.00$3.00Real estate');
    expect(row('NONE')).toBe('NONE————');
    expect(screen.queryByRole('button', { name: 'Get payout ratios' })).toBeNull();
  });

  it('puts losses above any ratio', async () => {
    const { user } = show(<PayoutRatios stocks={stocks} cache={cache} onCache={() => {}} />);
    await user.click(button(/^Payout/));
    expect(rowHeaders(screen.getByRole('table'))).toEqual(['LOSS', 'O', 'KO', 'NONE']);
  });

  it('asks for a key when something is not fetched', () => {
    show(<PayoutRatios stocks={[{ symbol: 'NEW' }]} cache={{}} onCache={() => {}} />);
    expect(pageText()).toContain('To fetch them, first save an Alpha Vantage key in Settings.');
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('what you really own', () => {
  const fund = (expenseRatio: number, ...names: [string, number][]) => ({
    expenseRatio,
    sectors: [],
    holdings: names.map(([s, w]): [string, number, string] => [s, w, `${s} INC`]),
  });
  const cache: MarketCache = {
    AAA: { profile: fund(0.01, ['XOM', 0.5], ['KO', 0.3]), profileFetchedAt: now() },
    BBB: { profile: fund(0.0005, ['XOM', 0.5], ['KO', 0.4]), profileFetchedAt: now() },
    EMPTY: { profile: null, profileFetchedAt: now() },
  };
  const holdings = [
    holding('AAA', 10, 100, 1, { stock: false }),
    holding('BBB', 5, 100, 1, { stock: false }),
    holding('EMPTY', 1, 100, 1, { stock: false }),
    holding('XOM', 2, 100, 1, { stock: true }),
    holding('NOPRICE', 1, undefined, 1),
  ];
  const setup = (list = holdings) => {
    saveCacheFixture(cache);
    return show(<Exposure holdings={list} />);
  };
  const table = (column: string) =>
    screen.getAllByRole('table').find((t) => within(t).queryByRole('button', { name: new RegExp(`^${column}`) }))!;

  it('says what is left out', () => {
    setup();
    expect(pageText()).toContain('No fund data for: EMPTY.');
    expect(pageText()).toContain('Left out for lack of a price: NOPRICE.');
    expect(pageText()).toContain('Counted as individual stocks: XOM.');
  });

  it('adds up companies held directly and through funds', () => {
    setup();
    const xom = within(table('Company')).getByRole('row', { name: /^XOM/ }).textContent;
    expect(xom).toContain('held directly $200.00, AAA $500.00, BBB $250.00');
    expect(xom).toContain('$950.00');
  });

  it('narrows companies by how they are held', () => {
    setup();
    fireEvent.change(screen.getByRole('combobox', { name: 'Held' }), { target: { value: 'Directly' } });
    expect(within(table('Company')).getAllByRole('rowheader')).toHaveLength(1);
  });

  it('points out funds that duplicate each other, and what each charges', () => {
    setup();
    expect(within(table('Funds')).getByRole('row', { name: /AAA and BBB/ }).textContent).toContain('$1,500.00');
    const fees = within(table('Ratio')).getByRole('row', { name: /^AAA/ }).textContent;
    expect(fees).toBe('AAA$1,000.001.00%$10.00');
    expect(pageText()).toContain('$10.25');
  });

  it('asks for a key to fetch what is missing', () => {
    setup([holding('CCC', 1, 100, 1, { stock: false })]);
    expect(pageText()).toContain('To fetch fund details, first save an Alpha Vantage key in Settings.');
    expect(pageText()).toContain('Not looked up yet: CCC.');
  });

  it('needs priced holdings', () => {
    setup([]);
    expect(pageText()).toContain('Add holdings with prices to see what is inside this portfolio.');
  });
});

describe('overview', () => {
  const setup = (holdings: Holding[], profile: Profile = {}, cache: MarketCache = {}) => {
    const onOpen = vi.fn();
    saveCacheFixture(cache);
    return { ...show(<Overview holdings={holdings} profile={profile} onOpen={onOpen} />), onOpen };
  };
  const check = (title: string) => screen.getByText(title, { selector: 'p' }).closest('li')!.textContent;

  it('starts by sending you to add holdings', async () => {
    const { user, onOpen } = setup([]);
    await user.click(button('Open Portfolio'));
    expect(onOpen).toHaveBeenCalledWith('portfolio');
  });

  it('asks for an income goal when there is none', async () => {
    const { user, onOpen } = setup([holding('KO', 10, 70, 2)]);
    await user.click(button('Open Plan'));
    expect(onOpen).toHaveBeenCalledWith('plan');
  });

  it('shows progress to the goal and what the funds cost', () => {
    const cache: MarketCache = { VTI: { profile: { expenseRatio: 0.001, sectors: [], holdings: [] } } };
    setup([holding('VTI', 10, 100, 12), holding('SCHD', 1, 100, 0)], { incomeTarget: 20 }, cache);
    expect(pageText()).toContain('$10.00 of $20.00 a month, 50% of the way.');
    expect(pageText()).toContain('Fund fees: about $1.00 a year for the funds checked so far.');
  });

  it('shows the asset allocation in the five brokerage classes', async () => {
    setup([
      holding('VTI', 10, 100, 2), // domestic
      holding('VXUS', 4, 100, 2), // foreign
      holding('BND', 2.4, 100, 2), // bonds
      holding('SPAXX', 160, 1, 0.04, { cash: true }), // short term
      holding('ODD', 1, 200, 0, { stock: false }), // unrecognized fund: other
    ]);
    const list = await screen.findByRole('list', { name: 'Asset allocation' }, { timeout: 10_000 });
    expect(list.textContent).toContain('Domestic stock 50.0%');
    expect(list.textContent).toContain('Foreign stock 20.0%');
    expect(list.textContent).toContain('Bonds 12.0%');
    expect(list.textContent).toContain('Short term 8.0%');
    expect(list.textContent).toContain('Other 10.0%');
    expect(pageText()).toContain('count as Other (ODD).');
  });

  it('lists what to look at first, each opening its view', async () => {
    const cache: MarketCache = {
      LOSS: { payments: [{ exDate: daysAgo(30), amount: 1 }], adjusted: true, longHistory: true, earnings: { eps: -1, dividend: 1 } },
    };
    const { user, onOpen } = setup(
      [holding('LOSS', 10, 50, 1, { stock: true }), holding('NEW', 1, undefined, undefined)],
      { targetSource: 'own', target: { us: 50 } },
      cache,
    );
    expect(pageText()).toMatch(/\d things? to look at/);
    expect(check('Missing figures')).toContain('1 without a price, 1 without a dividend.');
    expect(check('Dividend safety')).toContain('Warning signs: LOSS.');
    expect(check('Target mix')).toContain('Your own target adds to 50%, not 100%.');
    expect(check('One company')).toContain('LOSS is at least 100% of the portfolio.');
    await user.click(button('Open Dividends for Dividend safety'));
    expect(onOpen).toHaveBeenCalledWith('dividends');
  });
});

describe('plan', () => {
  const holdings = [
    holding('VTI', 10, 100, 2),
    holding('KO', 10, 70, 2, { stock: true, costPerShare: 50 }),
    holding('ODD', 1, 100, 0, { stock: true }),
    holding('SPAXX', 100, 1, 0.04, { cash: true }),
  ];
  const answered: Profile = { goal: 'income', horizon: 'long', risk: 'medium' };

  function setup(start: Profile = {}, list = holdings) {
    const onProfile = vi.fn();
    const onCreate = vi.fn();
    function Page() {
      const [profile, setProfile] = useState(start);
      return (
        <PlanView
          profile={profile}
          portfolio={{ id: 'p', name: 'Mine', kind: 'current', updatedAt: '', holdings: list }}
          allHoldings={list}
          cache={{}}
          onProfile={(p) => {
            onProfile(p);
            setProfile(p);
          }}
          onCategory={() => {}}
          onStock={() => {}}
          onCreate={onCreate}
        />
      );
    }
    const ui = show(<Page />);
    const saved = () => onProfile.mock.lastCall![0] as Profile;
    return { ...ui, onCreate, saved };
  }
  const radio = (name: string) => screen.getByRole('radio', { name });
  const field = (name: string) => screen.getByRole('textbox', { name });
  const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

  it('saves your answers and then suggests a mix', async () => {
    const { user, saved } = setup();
    expect(pageText()).toContain('Answer the first three questions');
    await user.click(radio('Dividend income'));
    await user.click(radio('7 to 15 years'));
    await user.click(radio('Hold and wait'));
    await user.click(radio('Not yet'));
    expect(saved()).toMatchObject({ ...answered, emergencyFund: 'no' });
    expect(pageText()).toContain('70% in stocks and real estate');
    expect(pageText()).toContain('consider setting aside a few months of expenses');
  });

  it('saves amounts and says what an income goal takes', () => {
    const { saved } = setup(answered);
    expect(pageText()).toContain('Enter the monthly dividend income you want');
    type('Monthly dividend income you want', '100');
    type('Monthly contribution', '50');
    type('Extra cash to invest now', '1000');
    expect(saved()).toMatchObject({ incomeTarget: 100, monthly: 50, lumpSum: 1000 });
    expect(pageText()).toMatch(/\$100\.00 a month needs about \$[\d,]+\.\d\d\./);
    expect(pageText()).toContain('If the yield is one point lower, it takes');
  });

  it('takes your own percentages, starting from the suggestion', async () => {
    const { user, saved } = setup(answered);
    await user.click(radio('My own percentages'));
    expect(saved().target).toEqual({ us: 14, dividend: 35, intl: 14, reit: 7, bonds: 25, cash: 5 });
    type('US stocks', '20');
    expect(pageText()).toContain('Remove 6% to get to 100%.');
    expect(pageText()).toContain('Make your percentages add to 100% to see the plan.');
    type('US stocks', '10');
    expect(pageText()).toContain('Add 4% to reach 100%.');
    await user.click(button('Copy the suggestion'));
    expect(pageText()).toContain('Your target mix');
    await user.click(button('Copy what I have now'));
    expect(Object.values(saved().target!).reduce((a, b) => a! + b!, 0)).toBe(100);
    await user.click(radio('The suggestion from my answers'));
    expect(saved().targetSource).toBe('suggested');
  });

  it('switches the example funds to Fidelity and lets you pick one', async () => {
    const { user, saved } = setup(answered);
    await user.selectOptions(screen.getByLabelText('Which funds should the examples favor?'), 'fidelity');
    expect(pageText()).toContain('Fidelity has no total US market ETF.');
    fireEvent.change(screen.getByRole('combobox', { name: 'Example fund for US stocks' }), { target: { value: 'ONEQ' } });
    expect(saved().picks).toMatchObject({ us: 'ONEQ' });
  });

  it('creates a portfolio of example funds from everything', async () => {
    const { user, onCreate } = setup(answered);
    expect(pageText()).toContain('Invests $1,900.00');
    await user.click(button('Create potential portfolio'));
    const [picks, keep] = onCreate.mock.lastCall!;
    expect(keep).toEqual([]);
    expect(picks.map((p: { symbol: string }) => p.symbol)).toContain('SCHD');
    expect(picks.reduce((s: number, p: { amount: number }) => s + p.amount, 0)).toBeCloseTo(1900);
  });

  it('can keep your funds and move only the stocks', async () => {
    const { user, onCreate } = setup(answered);
    await user.click(radio('Keep my funds, move individual stocks into ETFs'));
    expect(pageText()).toContain('Individual stocks: 2');
    expect(pageText()).toContain('Worth $800.00 and paying $20.00 a year.');
    expect(pageText()).toContain('Estimated gain on these stocks: $200.00 (no cost basis for 1).');
    expect(pageText()).toContain('selling at a gain can mean a tax bill');
    await user.click(button('Create potential portfolio'));
    expect(onCreate.mock.lastCall![1].map((h: Holding) => h.symbol)).toEqual(['VTI', 'SPAXX']);
  });

  it('has nothing to invest in an empty portfolio', () => {
    setup(answered, []);
    expect(pageText()).toContain('Add holdings or extra cash first.');
    expect(button('Create potential portfolio').disabled).toBe(true);
  });
});
