// @vitest-environment jsdom
// Every screen that looks things up: what it asks, saves and says.
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DAILY_LIMIT, usage } from '../lib/usage';
import { fakeApi } from '../test/fakeApi';
import { holding, requestsMade, saveCacheFixture, savedCache, show, useKeys } from '../test/render';
import AddMoney from './AddMoney';
import DividendHistory from './DividendHistory';
import Exposure from './Exposure';
import FundCompare from './FundCompare';
import MarketData from './MarketData';
import PayoutRatios from './PayoutRatios';
import PlanDividends from './PlanDividends';

const stopped = /^Stopped: .* Anything already fetched has been kept\.$/;
const status = (text: string | RegExp) => screen.findByText(text, {}, { timeout: 5000 });
const click = async (ui: ReturnType<typeof show>, name: RegExp) => ui.user.click(screen.getByRole('button', { name }));

describe('prices and dividends', () => {
  const setup = () => {
    const onData = vi.fn();
    const ui = show(<MarketData holdings={[holding('VTI', 1)]} onData={onData} onSettings={() => {}} />);
    return { ui, onData };
  };

  it('asks Alpha Vantage, saves and counts each request', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const { ui, onData } = setup();
    await click(ui, /Update prices/);
    await status('Up to date.');
    expect(calls).toEqual(['alpha:GLOBAL_QUOTE:VTI', 'alpha:DIVIDENDS:VTI']);
    expect(savedCache().VTI).toMatchObject({ price: 50, payments: [{ amount: 1.5 }] });
    expect(onData.mock.lastCall![0].VTI.price).toBe(50);
    expect(requestsMade()).toBe(2);
  });

  it('uses Massive first and needs Alpha Vantage for nothing it covers', async () => {
    useKeys({ massive: true });
    const calls = fakeApi();
    const { ui } = setup();
    await click(ui, /Update prices/);
    await status('Up to date.');
    expect(calls).toEqual(['massive:closes', 'massive:dividends:VTI']);
    expect(savedCache().VTI.price).toBe(50);
  });

  it('reports an unknown symbol', async () => {
    useKeys({ alpha: true });
    fakeApi({ unknown: ['VTI'] });
    const { ui } = setup();
    await click(ui, /Update prices/);
    await status(/No price found for: VTI/);
  });

  it('stops at the limit and remembers it is used up', async () => {
    useKeys({ alpha: true });
    fakeApi({ limited: true });
    const { ui } = setup();
    await click(ui, /Update prices/);
    await status(stopped);
    expect(usage().remaining).toBe(0);
  });
});

describe('fund details', () => {
  const holdings = [holding('VTI', 10, 100, 1)];

  it('looks up what funds hold', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const ui = show(<Exposure holdings={holdings} />);
    await click(ui, /Get fund details/);
    await status('Up to date.');
    expect(calls).toEqual(['alpha:ETF_PROFILE:VTI']);
    expect(savedCache().VTI.profile?.holdings).toEqual([['XOM', 0.5, 'EXXON']]);
    expect(requestsMade()).toBe(1);
  });

  it('says when the requests run out partway', async () => {
    useKeys({ alpha: true });
    localStorage.setItem('portfolio-analyzer:requests', JSON.stringify(Array(DAILY_LIMIT - 1).fill(Date.now())));
    fakeApi();
    const ui = show(<Exposure holdings={[...holdings, holding('SCHD', 1, 10, 1)]} />);
    await click(ui, /Get fund details/);
    await status("Today's requests are used up. Run it again tomorrow to continue.");
  });

  it('says when the browser cannot save', async () => {
    useKeys({ alpha: true });
    fakeApi();
    const set = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === 'portfolio-analyzer:market') throw new Error('full');
      set.call(this, key, value);
    });
    const ui = show(<Exposure holdings={holdings} />);
    await click(ui, /Get fund details/);
    await status(/Browser storage is full/);
    spy.mockRestore();
  });

  it('reports a failure', async () => {
    useKeys({ alpha: true });
    fakeApi({ offline: true });
    const ui = show(<Exposure holdings={holdings} />);
    await click(ui, /Get fund details/);
    await status(stopped);
  });
});

describe('payout ratios', () => {
  const setup = () => {
    const onCache = vi.fn();
    const ui = show(<PayoutRatios stocks={[{ symbol: 'KO' }]} cache={{}} onCache={onCache} />);
    return { ui, onCache };
  };

  it('looks up earnings', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const { ui, onCache } = setup();
    await click(ui, /Get payout ratios/);
    await status('Up to date.');
    expect(calls).toEqual(['alpha:OVERVIEW:KO']);
    expect(onCache.mock.lastCall![0].KO.earnings).toMatchObject({ eps: 4, dividend: 1 });
    expect(savedCache().KO.earnings?.sector).toBe('ENERGY');
  });

  it('stops at the limit', async () => {
    useKeys({ alpha: true });
    fakeApi({ limited: true });
    const { ui } = setup();
    await click(ui, /Get payout ratios/);
    await status(stopped);
    expect(usage().remaining).toBe(0);
  });
});

describe('example funds on the plan', () => {
  it('looks up their dividend history', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const onCache = vi.fn();
    const ui = show(<PlanDividends symbols={['SCHD']} cache={{}} onCache={onCache} />);
    await click(ui, /Check example funds/);
    await waitFor(() => expect(savedCache().SCHD?.payments).toHaveLength(1));
    expect(calls).toEqual(['alpha:DIVIDENDS:SCHD']);
    expect(onCache.mock.lastCall![0].SCHD.payments).toHaveLength(1);
  });

  it('reports a failure', async () => {
    useKeys({ alpha: true });
    fakeApi({ offline: true });
    const ui = show(<PlanDividends symbols={['SCHD']} cache={{}} onCache={() => {}} />);
    await click(ui, /Check example funds/);
    await status(stopped);
  });
});

describe('dividend history', () => {
  const holdings = [holding('KO', 10, 70, 2)];

  it('uses Massive, then says it is up to date', async () => {
    useKeys({ massive: true });
    const calls = fakeApi();
    const onData = vi.fn();
    const ui = show(<DividendHistory holdings={holdings} onData={onData} />);
    await click(ui, /Get dividend history/);
    await waitFor(() => expect(calls).toContain('massive:dividends:KO'));
    expect(onData).toHaveBeenCalled();
    expect(savedCache().KO.payments).toHaveLength(1);
  });

  it('asks Alpha Vantage without Massive', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const onData = vi.fn();
    const ui = show(<DividendHistory holdings={holdings} onData={onData} />);
    await click(ui, /Get dividend history/);
    await status('Up to date.');
    expect(calls).toEqual(['alpha:DIVIDENDS:KO']);
    expect(onData.mock.lastCall![0].KO.payments).toHaveLength(1);
  });

  it('stops at the limit', async () => {
    useKeys({ alpha: true });
    fakeApi({ limited: true });
    const ui = show(<DividendHistory holdings={holdings} onData={() => {}} />);
    await click(ui, /Get dividend history/);
    await status(stopped);
    expect(usage().remaining).toBe(0);
  });
});

describe('comparing two funds', () => {
  const choose = async (ui: ReturnType<typeof show>) => {
    await ui.user.type(screen.getByRole('combobox', { name: 'First fund' }), 'SCHD');
    await ui.user.type(screen.getByRole('combobox', { name: 'Second fund' }), 'VYM');
    await ui.user.click(await screen.findByRole('button', { name: /Get data/ }));
  };

  it('fetches both and shows them side by side', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const onData = vi.fn();
    const ui = show(<FundCompare holdings={[]} onData={onData} />);
    await choose(ui);
    await status('Side by side');
    await waitFor(() => expect(savedCache().VYM?.history).toHaveLength(1), { timeout: 8000 });
    expect(calls).toContain('alpha:ETF_PROFILE:SCHD');
    expect(onData).toHaveBeenCalled();
    expect(screen.getByRole('row', { name: /Expense ratio/ }).textContent).toContain('0.10%0.10%');
  });

  it('reports symbols that are not found', async () => {
    useKeys({ alpha: true });
    fakeApi({ unknown: ['SCHD', 'VYM'] });
    const ui = show(<FundCompare holdings={[]} onData={() => {}} />);
    await choose(ui);
    await status('No price found for: SCHD, VYM. Check the symbols.');
  });

  it('reports a failure', async () => {
    useKeys({ alpha: true });
    fakeApi({ offline: true });
    const ui = show(<FundCompare holdings={[]} onData={() => {}} />);
    await choose(ui);
    await status(stopped);
  });
});

describe('where to put new money', () => {
  const profile = { targetSource: 'own' as const, target: { dividend: 100 } };
  const setup = () => show(<AddMoney profile={profile} holdings={[]} allHoldings={[]} onCreate={() => {}} />);

  it('fetches what a suggested purchase lacks', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const ui = setup();
    await click(ui, /Get missing details/);
    await waitFor(() => expect(savedCache().SCHD?.price).toBe(50));
    await waitFor(() => expect(calls).toContain('alpha:DIVIDENDS:SCHD'));
  });

  it('stops at the limit', async () => {
    useKeys({ alpha: true });
    saveCacheFixture({});
    fakeApi({ limited: true });
    const ui = setup();
    await click(ui, /Get missing details/);
    await status(stopped);
    expect(usage().remaining).toBe(0);
  });
});
