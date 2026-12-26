// @vitest-environment jsdom
// Data status, the All accounts view, CSV import and Backup.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { combine } from '../lib/combine';
import type { AppData, Portfolio } from '../lib/types';
import { fakeApi } from '../test/fakeApi';
import { chooseFile, daysAgo, holding, pageText, saveCacheFixture, savedCache, show, useKeys } from '../test/render';
import { AllHoldings, ByAccount } from './AllAccounts';
import Backup from './Backup';
import CsvImport from './CsvImport';
import DataStatus from './DataStatus';

const portfolio = (id: string, holdings: Portfolio['holdings'], more: Partial<Portfolio> = {}): Portfolio => ({
  id,
  name: id,
  kind: 'current',
  updatedAt: '',
  holdings,
  ...more,
});
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('data status', () => {
  const portfolios = [portfolio('one', [holding('VTI', 1)])];
  const row = (name: RegExp) => screen.getByRole('row', { name }).textContent;

  it('has nothing to do without holdings', () => {
    show(<DataStatus portfolios={[portfolio('empty', [])]} />);
    expect(pageText()).toContain('Add holdings on the Portfolio tab first.');
  });

  it('lists what is missing and asks for a key', () => {
    show(<DataStatus portfolios={portfolios} />);
    expect(pageText()).toContain('Save a Massive or Alpha Vantage key on the Portfolio tab first.');
    expect(row(/^Prices/)).toContain('VTI1');
    expect(row(/^Payout ratios/)).toContain('None');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('names only the first few symbols', () => {
    const many = Array.from({ length: 10 }, (_, i) => holding(`AA${'ABCDEFGHIJ'[i]}`, 1));
    show(<DataStatus portfolios={[portfolio('many', many)]} />);
    expect(row(/^Prices/)).toContain('and 2 more10');
  });

  it('says what a run would take, then does it', async () => {
    useKeys({ alpha: true, massive: true });
    fakeApi();
    const { user } = show(<DataStatus portfolios={portfolios} />);
    expect(pageText()).toContain('Alpha Vantage request');
    expect(pageText()).toContain('Price history takes about 1 min.');
    await user.click(button('Fetch everything'));
    await screen.findByText('Done.', {}, { timeout: 8000 });
    expect(savedCache().VTI.price).toBe(50);
    expect(row(/^Prices/)).toContain('None');
  });

  it('can be stopped', async () => {
    useKeys({ alpha: true });
    fakeApi();
    const { user } = show(<DataStatus portfolios={[portfolio('two', [holding('VTI', 1), holding('SCHD', 1)])]} />);
    fireEvent.click(button('Fetch everything'));
    await user.click(button('Stop'));
    await screen.findByText('Stopped.', {}, { timeout: 8000 });
  });

  it('explains what one key alone leaves out', () => {
    useKeys({ massive: true });
    show(<DataStatus portfolios={portfolios} />);
    expect(pageText()).toContain('Without an Alpha Vantage key');
  });

  it('says when everything is up to date', () => {
    useKeys({ alpha: true });
    const at = new Date().toISOString();
    const fresh = { priceFetchedAt: at, dividendsFetchedAt: at, longHistory: true, profileFetchedAt: at, weeksFetchedAt: at, payments: [] };
    saveCacheFixture({ VTI: fresh, SPY: fresh });
    show(<DataStatus portfolios={portfolios} />);
    expect(pageText()).toContain('Everything is up to date.');
    expect(button('Fetch everything').disabled).toBe(true);
    expect(pageText()).toContain('A Massive key would cover most prices');
  });

  it('remembers the choice to carry on by itself', async () => {
    useKeys({ alpha: true });
    const { user } = show(<DataStatus portfolios={portfolios} />);
    const box = screen.getByRole('checkbox', { name: /Carry on by itself/ }) as HTMLInputElement;
    await user.click(box);
    expect(localStorage.getItem('portfolio-analyzer:auto-fetch')).toBe('yes');
    await user.click(box);
    expect(localStorage.getItem('portfolio-analyzer:auto-fetch')).toBeNull();
  });
});

describe('all accounts', () => {
  const combined = combine([
    portfolio('brokerage', [holding('VTI', 10, 100, 1), holding('KO', 2, 50)], { account: 'taxable' }),
    portfolio('roth', [holding('VTI', 5, 100, 1)]),
  ])!;

  it('shows each account and opens one', async () => {
    const onOpen = vi.fn();
    const { user } = show(<ByAccount accounts={combined.accounts} onOpen={onOpen} />);
    expect(screen.getByRole('row', { name: /^brokerage/ }).textContent).toBe('brokerageTaxable$1,100.00$10.0068.8%');
    expect(screen.getByRole('row', { name: /^roth/ }).textContent).toContain('Not set');
    await user.click(button('roth'));
    expect(onOpen).toHaveBeenCalledWith('roth');
  });

  it('adds up holdings and finds them by account', async () => {
    const { user } = show(<AllHoldings combined={combined} />);
    expect(screen.getByRole('row', { name: /^VTI/ }).textContent).toBe('VTI15$1,500.00$15.00brokerage, roth');
    expect(screen.getByRole('row', { name: /^KO/ }).textContent).toContain('—');
    await user.type(screen.getByRole('textbox', { name: 'Symbol, name or account' }), 'roth');
    expect(screen.queryByRole('row', { name: /^KO/ })).toBeNull();
  });
});

describe('CSV import', () => {
  const file = 'Symbol,Quantity,Last Price\nVTI,10,$300.00\nSCHD,5,$28.00\nPending Activity,,\n';
  const accounts = 'Account Name,Symbol,Quantity\nIndividual,VTI,10\nROTH IRA,SCHD,5\n';
  const setup = (hasHoldings = false, content = file) => {
    const onImport = vi.fn();
    const ui = show(<CsvImport hasHoldings={hasHoldings} onImport={onImport} />);
    return { ...ui, onImport, load: () => chooseFile(ui.user, 'positions.csv', content) };
  };
  const imported = (onImport: ReturnType<typeof vi.fn>) =>
    onImport.mock.lastCall![0].map((h: { symbol: string; shares: number }) => `${h.symbol} ${h.shares}`);

  it('previews, then imports', async () => {
    const { user, onImport, load } = setup();
    await load();
    expect(await screen.findByText(/2 holdings found: VTI \(10\), SCHD \(5\)/)).toBeTruthy();
    expect(pageText()).toContain('1 rows will be skipped');
    await user.click(button('Import'));
    expect(imported(onImport)).toEqual(['VTI 10', 'SCHD 5']);
    expect(onImport.mock.lastCall![1]).toBe('replace');
    expect(screen.getByText('Holdings imported: 2.')).toBeTruthy();
  });

  it('can add to what is there, or be cancelled', async () => {
    const { user, onImport, load } = setup(true);
    await load();
    await user.click(await screen.findByRole('button', { name: 'Add to existing' }));
    expect(onImport.mock.lastCall![1]).toBe('add');
    await load();
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/holdings found/)).toBeNull();
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it('waits until the needed columns are chosen', async () => {
    const { load } = setup();
    await load();
    const shares = await screen.findByRole('combobox', { name: /^Shares/ });
    fireEvent.change(shares, { target: { value: '' } });
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    fireEvent.change(shares, { target: { value: '1' } });
    expect(button('Import')).toBeTruthy();
  });

  it('says when a file has no rows', async () => {
    const { load } = setup(false, 'Symbol,Quantity\n');
    await load();
    expect(await screen.findByText('No rows found in that file.')).toBeTruthy();
  });

  it('asks which account to take and notes its type', async () => {
    const { user, onImport, load } = setup(false, accounts);
    await load();
    const which = await screen.findByRole('combobox', { name: /Which account/ });
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    fireEvent.change(which, { target: { value: 'ROTH IRA' } });
    expect(pageText()).toContain('This portfolio will be marked as Roth IRA.');
    await user.click(button('Import'));
    expect(imported(onImport)).toEqual(['SCHD 5']);
    expect(onImport.mock.lastCall![2]).toBe('roth');
  });

  it('can combine all the accounts in a file', async () => {
    const { user, onImport, load } = setup(false, accounts);
    await load();
    fireEvent.change(await screen.findByRole('combobox', { name: /Which account/ }), { target: { value: '*' } });
    await user.click(button('Import'));
    expect(imported(onImport)).toEqual(['VTI 10', 'SCHD 5']);
    expect(onImport.mock.lastCall![2]).toBeUndefined();
  });
});

describe('backup', () => {
  const data: AppData = { version: 1, portfolios: [portfolio('restored', [holding('VTI', 3)])] };
  const setup = () => {
    const onDownload = vi.fn();
    const onRestore = vi.fn();
    const ui = show(<Backup onDownload={onDownload} onRestore={onRestore} />);
    return { ...ui, onDownload, onRestore };
  };

  it('downloads on request', async () => {
    const { user, onDownload } = setup();
    expect(pageText()).toContain('No backup yet from this browser.');
    await user.click(button('Download backup'));
    expect(onDownload).toHaveBeenCalled();
  });

  it('says when the last backup was', () => {
    show(<Backup lastAt={`${daysAgo(1)}T12:00:00Z`} onDownload={() => {}} onRestore={() => {}} />);
    expect(pageText()).toContain('Last backup: ');
  });

  it('restores portfolios and lookups after you confirm', async () => {
    saveCacheFixture({ KO: { price: 70 } });
    const { user, onRestore } = setup();
    const backup = { ...data, market: { VTI: { price: 300, priceFetchedAt: new Date().toISOString() } } };
    await chooseFile(user, 'backup.json', JSON.stringify(backup));
    const dialog = await screen.findByRole('dialog');
    expect(onRestore).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(onRestore).toHaveBeenCalled());
    expect(onRestore.mock.lastCall![0].portfolios[0].name).toBe('restored');
    expect(savedCache()).toMatchObject({ KO: { price: 70 }, VTI: { price: 300 } });
    expect(screen.getByText('Backup restored.')).toBeTruthy();
  });

  it('refuses a file that is not a backup', async () => {
    const { user, onRestore } = setup();
    await chooseFile(user, 'bad.json', 'nonsense');
    expect(await screen.findByText('The file is not valid JSON.')).toBeTruthy();
    await chooseFile(user, 'other.json', '{}');
    expect(await screen.findByText(/not a Portfolio Analyzer backup/)).toBeTruthy();
    expect(onRestore).not.toHaveBeenCalled();
  });
});
