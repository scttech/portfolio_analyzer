// @vitest-environment jsdom
// Projections, the range of outcomes, the income calendar and the signal notice.
import { fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { MarketCache } from '../lib/market';
import type { ProjectionSettings } from '../lib/projection';
import { daysAgo, holding, pageText, saveCacheFixture, show } from '../test/render';
import IncomeCalendar from './IncomeCalendar';
import Projections from './Projections';
import SignalNotice from './SignalNotice';

const holdings = [holding('KO', 100, 100, 5, { stock: true })];
const flat: ProjectionSettings = {
  years: 10,
  reinvest: false,
  growth: [0, 1, 2].map(() => ({ priceGrowth: 0, dividendGrowth: 0 })),
};
const field = (name: string | RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } });

/** Keeps the settings as the app would, and reports each change. */
function setup(start?: ProjectionSettings, props: Partial<Parameters<typeof Projections>[0]> = {}) {
  const onSettings = vi.fn();
  const onMonthly = vi.fn();
  function Page() {
    const [settings, setSettings] = useState(start);
    const [monthly, setMonthly] = useState<number>(props.monthly ?? 0);
    return (
      <Projections
        value={10_000}
        income={500}
        holdings={holdings}
        {...props}
        settings={settings}
        onSettings={(s) => {
          onSettings(s);
          setSettings(s);
        }}
        monthly={monthly}
        onMonthly={(n) => {
          onMonthly(n);
          setMonthly(n ?? 0);
        }}
      />
    );
  }
  return { ...show(<Page />), onSettings, onMonthly };
}

describe('projections', () => {
  it('asks for something to project', () => {
    setup(undefined, { value: 0, income: 0 });
    expect(pageText()).toContain('Add priced holdings or a monthly contribution to see a projection.');
    expect(screen.queryByText('Figures')).toBeNull();
  });

  it('shows each year when nothing grows and dividends are taken as cash', () => {
    setup(flat, { account: 'taxable' });
    expect(pageText()).toContain('Starts at $10,000.00 yielding 5.00%.');
    expect(pageText()).toContain('Dividends are taxed');
    const figures = screen.getAllByRole('table')[0];
    expect(within(figures).getAllByRole('row')).toHaveLength(11);
    expect(within(figures).getAllByRole('row')[10].textContent).toBe('10$10K$10K / $500$10K / $500$10K / $500');
    expect(pageText()).toContain('Dividends taken as cash over 10 years: Low $5,000.00, Middle $5,000.00, High $5,000.00.');
  });

  it('shows every fifth year of a long projection, and the last', () => {
    setup({ ...flat, years: 22, reinvest: true });
    const rows = within(screen.getAllByRole('table')[0]).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.firstChild!.textContent)).toEqual(['5', '10', '15', '20', '22']);
    expect(pageText()).not.toContain('Dividends taken as cash');
  });

  it('saves each setting that is changed', async () => {
    const { user, onSettings, onMonthly } = setup(flat);
    type('Years', '30');
    expect(onSettings.mock.lastCall![0].years).toBe(30);
    type('Monthly contribution', '250');
    expect(onMonthly).toHaveBeenLastCalledWith(250);
    await user.click(screen.getByRole('switch', { name: 'Reinvest dividends' }));
    expect(onSettings.mock.lastCall![0].reinvest).toBe(true);
    type('High: price growth', '7');
    expect(onSettings.mock.lastCall![0].growth[2]).toMatchObject({ priceGrowth: 7, dividendGrowth: 0 });
    type('Low: dividend growth', '-2');
    expect(onSettings.mock.lastCall![0].growth[0]).toMatchObject({ priceGrowth: 0, dividendGrowth: -2 });
  });
});

describe('range of outcomes', () => {
  const weeks = Array.from({ length: 80 }, (_, i): [string, number] => [daysAgo((80 - i) * 7), 100 + (i % 2) * 4]);

  it('assumes a swing without price history, and takes your own', async () => {
    const { user, onSettings } = setup(flat, { goal: 10 });
    expect(pageText()).toContain('An assumed figure, typical of a mostly stock portfolio.');
    expect(pageText()).toMatch(/of runs ended with less than the \$10,000\.00 put in/);
    expect(pageText()).toMatch(/paid at least your goal of \$10\.00 a month/);
    type('Yearly swing', '30');
    expect(onSettings.mock.lastCall![0].swing).toBe(30);
    expect(pageText()).toContain('Your own figure.');
    await user.click(screen.getByRole('button', { name: 'Use the assumed figure' }));
    expect(onSettings.mock.lastCall![0].swing).toBeUndefined();
  });

  it('measures the swing from price history', () => {
    saveCacheFixture({ KO: { weeks }, VTI: { weeks } });
    setup({ ...flat, swing: 25 });
    expect(screen.getByRole('button', { name: /^Use the measured [\d.]+%$/ })).toBeTruthy();
  });

  it('says how much history the measured figure rests on', () => {
    saveCacheFixture({ KO: { weeks }, VTI: { weeks } });
    setup(flat);
    expect(pageText()).toMatch(/Measured from \d+ weeks of your holdings' prices\./);
    expect(pageText()).toContain('often calmer than the long run');
  });
});

const warned: MarketCache = {
  LOSS: { payments: [{ exDate: daysAgo(30), amount: 1 }], adjusted: true, longHistory: true, earnings: { eps: -1, dividend: 1 } },
  RICH: { payments: [{ exDate: daysAgo(30), amount: 1.5 }], adjusted: true, longHistory: true },
};

describe('signal notice', () => {
  it('names the income with signals', () => {
    show(
      <SignalNotice holdings={[holding('LOSS', 10, 50, 1), holding('RICH', 10, 10, 1.5)]} cache={warned} note="Take care." />,
    );
    expect(pageText()).toContain('Warning signs: LOSS ($10.00 a year).');
    expect(pageText()).toContain('Worth a look: RICH ($15.00 a year).');
    expect(pageText()).toContain('Take care.');
  });

  it('stays out of the way otherwise', () => {
    show(<SignalNotice holdings={holdings} cache={{}} note="Take care." />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('income calendar', () => {
  const quarterly = [20, 110, 200, 290].map((n) => ({ exDate: daysAgo(n), amount: 0.5 }));
  const cache: MarketCache = { KO: { payments: quarterly, adjusted: true } };
  const list = [holding('KO', 10, 70, 2), holding('SPAXX', 1200, 1, 0.05, { cash: true }), holding('NEW', 1, 10, 3)];

  it('spreads the year over twelve months and names what has no dates', () => {
    show(<IncomeCalendar holdings={list} cache={cache} />);
    expect(pageText()).toContain('$3.00 a year is not on the calendar yet');
    expect(pageText()).toContain('No payment dates for: NEW.');
    expect(pageText()).toContain('Scheduled total: $80.00.');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(13);
  });

  it('narrows to one holding', () => {
    show(<IncomeCalendar holdings={list} cache={cache} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Holding' }), { target: { value: 'KO' } });
    expect(pageText()).toContain('Scheduled total: $20.00.');
    expect(within(screen.getByRole('table')).queryByText(/SPAXX/)).toBeNull();
  });

  it('says when nothing is scheduled', () => {
    show(<IncomeCalendar holdings={[]} cache={{}} />);
    expect(pageText()).toContain('No scheduled payments yet.');
    expect(screen.queryByRole('table')).toBeNull();
  });
});
