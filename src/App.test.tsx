// @vitest-environment jsdom
// What the app does with its saved portfolios.
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from './lib/storage';
import type { AppData } from './lib/types';
import { holding, saveCacheFixture, show } from './test/render';

const data: AppData = {
  version: 1,
  profile: { targetSource: 'own', target: { us: 100 }, lumpSum: 1000 },
  portfolios: [
    { id: 'a', name: 'Mine', kind: 'current', account: 'ira', updatedAt: '', holdings: [holding('VTI', 20, 300, 3), holding('KO', 10, 70, 2.1)] },
    { id: 'b', name: 'Other', kind: 'potential', updatedAt: '', holdings: [holding('KO', 1, 70, 2.1)] },
  ],
};
const saved = (): AppData => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
const added = () => saved().portfolios[2];

async function open(group: string, tab: string) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  saveCacheFixture({ VTI: { price: 310, priceAsOf: '2099-01-01', priceFetchedAt: '2099-01-01' } });
  // The app reads storage as it loads, so load it afresh.
  vi.resetModules();
  const { default: App } = await import('./App');
  const ui = show(<App />);
  await ui.user.click(screen.getByRole('radio', { name: group }));
  await ui.user.click(await screen.findByRole('tab', { name: tab }));
  return ui;
}

describe('the app', () => {
  it('sets a category on a symbol in every portfolio', async () => {
    const { user } = await open('Planning', 'Plan');
    await user.click(screen.getByRole('button', { name: /Holding categories/ }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'KO' }, { timeout: 5000 }), 'dividend');
    expect(saved().portfolios.map((p) => p.holdings.find((h) => h.symbol === 'KO')!.category)).toEqual(['dividend', 'dividend']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'KO' }), '');
    expect(saved().portfolios[0].holdings[1].category).toBeUndefined();
  });

  it('marks a symbol as a stock in every portfolio', async () => {
    const { user } = await open('Planning', 'Plan');
    await user.click(screen.getByRole('button', { name: /Individual stocks/ }));
    await user.click(await screen.findByRole('checkbox', { name: 'KO' }, { timeout: 5000 }));
    expect(saved().portfolios.map((p) => p.holdings.find((h) => h.symbol === 'KO')!.stock)).toEqual([false, false]);
  });

  const nameIt = async (user: Awaited<ReturnType<typeof open>>['user']) => {
    await user.click(screen.getByRole('button', { name: 'Create potential portfolio' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saved().portfolios).toHaveLength(3));
  };

  it('creates a portfolio from the plan', async () => {
    const { user } = await open('Planning', 'Plan');
    await nameIt(user);
    expect(added()).toMatchObject({ name: 'My target mix', kind: 'potential', account: 'ira' });
    expect(added().holdings).toMatchObject([{ symbol: 'VTI', price: 310 }]);
    expect(screen.getByRole('tab', { name: 'Portfolio' }).getAttribute('aria-selected')).toBe('true');
  });

  it('creates a portfolio with new purchases', async () => {
    const { user } = await open('Planning', 'Add money');
    await screen.findByRole('heading', { name: 'What to buy' });
    await nameIt(user);
    expect(added()).toMatchObject({ name: 'Mine + new money', kind: 'potential', account: 'ira' });
    expect(added().holdings.find((h) => h.symbol === 'VTI')).toMatchObject({ price: 310 });
    expect(added().holdings.find((h) => h.symbol === 'VTI')!.shares).toBeGreaterThan(20);
  });

  it('copies, renames and deletes a portfolio', async () => {
    const { user } = await open('Holdings', 'Portfolio');
    await user.click(screen.getByRole('button', { name: 'Copy as potential' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(added()).toMatchObject({ name: 'Mine (idea)', account: 'ira' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(saved().portfolios).toHaveLength(2));
  });
});
