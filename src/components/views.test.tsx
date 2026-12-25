// @vitest-environment jsdom
// The figures each screen shows from saved data.
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MarketCache } from '../lib/market';
import { summarize } from '../lib/portfolio';
import { daysAgo, holding, pageText, saveCacheFixture, show } from '../test/render';
import AddMoney from './AddMoney';
import Compare from './Compare';
import DividendHistory from './DividendHistory';
import Exposure from './Exposure';
import Risk from './Risk';
import Summary from './Summary';
import YieldWhatIf from './YieldWhatIf';

const holdings = [holding('VTI', 20, 300, 3), holding('KO', 10, 70, 2.1, { stock: true })];
const weeks = (step: number) =>
  Array.from({ length: 80 }, (_, i): [string, number] => [daysAgo((80 - i) * 7), 100 + i * step + (i % 4)]);
const cache: MarketCache = {
  VTI: { weeks: weeks(0.5), profile: { expenseRatio: 0.0003, sectors: [['ENERGY', 1]], holdings: [['XOM', 0.25, 'EXXON']] } },
  KO: { weeks: weeks(0.2), earnings: { sector: 'CONSUMER DEFENSIVE' } },
  SPY: { weeks: weeks(0.4) },
  SCHD: { price: 50, payments: [{ exDate: daysAgo(30), amount: 2 }], adjusted: true },
};

describe('portfolio summary', () => {
  it('shows the four totals and the tax note', () => {
    show(<Summary summary={summarize(holdings)} account="taxable" />);
    for (const text of ['Value', '$6,700.00', 'Annual dividend income', '$81.00', 'Monthly average', '$6.75', 'Yield', '1.21%']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(pageText()).toContain('Taxable account.');
  });

  it('shows a dash without a yield', () => {
    show(<Summary summary={summarize([])} />);
    expect(screen.getByText('—')).toBeTruthy();
  });
});

describe('yield what-if', () => {
  const setup = () => {
    saveCacheFixture(cache);
    return show(<YieldWhatIf holdings={holdings} allHoldings={holdings} incomeGoal={20} />);
  };
  const totals = () => screen.getAllByRole('status')[0].textContent;
  const balance = (symbol: string) => screen.getByRole('textbox', { name: `What-if balance for ${symbol}` }) as HTMLInputElement;
  const clearLimits = () => {
    for (const label of [/Most in one holding/, /Most in one company/, /Most in one sector/]) {
      fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value: '' } });
    }
  };

  it('follows a typed balance and puts it back', async () => {
    const { user } = setup();
    expect(totals()).toContain('1.21%');
    fireEvent.change(balance('KO'), { target: { value: '1700' } });
    expect(totals()).toContain('$111.00');
    expect(totals()).toContain('$1,000.00 more');
    await user.click(screen.getByRole('button', { name: 'Reset balances' }));
    expect(totals()).toContain('no change');
  });

  it('suggests what to add, and takes a button to reach a target', async () => {
    const { user } = setup();
    clearLimits();
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    expect(pageText()).toContain('reaches $240.00 a year');
    expect(balance('KO').value).toBe('$6,000');
    expect(totals()).toContain('$240.00');
    await user.click(screen.getByRole('button', { name: 'Reset balances' }));
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Target yield' })[0], { target: { value: '2' } });
    await user.click(screen.getByRole('button', { name: /^Add .* to KO$/ }));
    expect(totals()).toContain('2.00%');
  });

  it('brings in a fund that is not held, when asked', async () => {
    const { user } = setup();
    clearLimits();
    await user.click(screen.getByRole('checkbox', { name: /Also consider dividend funds/ }));
    expect(pageText()).toContain('Not considered for lack of a saved price and dividend: VYM, DGRO.');
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    expect(balance('SCHD').value).not.toBe('');
    expect(screen.getAllByText('not held').length).toBeGreaterThan(1);
    expect(totals()).toContain('$240.00');
    await user.click(screen.getByRole('button', { name: 'Reset balances' }));
    expect(screen.queryByRole('textbox', { name: 'What-if balance for SCHD' })).toBeNull();
  });

  it('splits everything from the start', async () => {
    const { user } = setup();
    clearLimits();
    fireEvent.change(screen.getByRole('combobox', { name: /How to get there/ }), { target: { value: 'scratch' } });
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    expect(pageText()).toContain('$240.00 a year takes $8,000.00 split like this, yielding 3.00%.');
    expect(balance('VTI').value).toBe('$0');
  });
});

describe('figures on other screens', () => {
  it('compares two portfolios', () => {
    const portfolio = (id: string, list: typeof holdings) => ({ id, name: id, kind: 'current' as const, updatedAt: '', holdings: list });
    show(<Compare portfolios={[portfolio('one', holdings), portfolio('two', [holdings[1]])]} activeId="one" monthly={0} />);
    const row = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) }).textContent;
    expect(row('Yield')).toBe('Yield1.2%3.0%');
    expect(row('Largest position')).toContain('VTI 89.6%');
  });

  it('looks through funds', () => {
    saveCacheFixture(cache);
    show(<Exposure holdings={holdings} />);
    expect(pageText()).toContain('22.4% is in companies through funds, 10.4% in stocks you hold');
    expect(pageText()).toContain('0.03%');
  });

  it('measures risk', () => {
    saveCacheFixture(cache);
    show(<Risk holdings={holdings} />);
    expect(pageText()).toMatch(/\d+\.\d%/);
    expect(screen.queryByText(/Nothing to measure yet/)).toBeNull();
  });

  it('shows dividend growth', () => {
    const payments = Array.from({ length: 48 }, (_, i) => ({ exDate: daysAgo(30 + (47 - i) * 91), amount: 0.4 + i * 0.01 }));
    saveCacheFixture({ KO: { payments, longHistory: true, adjusted: true, dividendsFetchedAt: new Date().toISOString() } });
    show(<DividendHistory holdings={[holdings[1]]} onData={() => {}} />);
    expect(pageText()).toMatch(/grown \+\d+\.\d% a year over 5 years/);
  });

  it('shows the mix before and after new money', () => {
    saveCacheFixture(cache);
    show(
      <AddMoney profile={{ targetSource: 'own', target: { dividend: 100 }, lumpSum: 1000 }} holdings={holdings} allHoldings={holdings} onCreate={() => {}} />,
    );
    const row = screen.getByRole('row', { name: /^Dividend stocks/ });
    expect(within(row).getByText('100%')).toBeTruthy();
    expect(pageText()).toContain('Yearly dividend income goes from $81.00 to $121.00');
  });
});
