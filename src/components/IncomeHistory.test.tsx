// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Portfolio, Snapshot } from '../lib/types';
import { pageText, show } from '../test/render';
import IncomeHistory from './IncomeHistory';

const account = (history: Snapshot[]): Portfolio => ({ id: 'a', name: 'a', kind: 'current', updatedAt: '', holdings: [], history });
const history: Snapshot[] = [
  { date: '2026-10-05', value: 1000, holdings: [['KO', 10, 2]] },
  { date: '2026-11-05', value: 1600, holdings: [['KO', 15, 2.2]] },
];
const setup = (accounts: Portfolio[]) => {
  const onRemove = vi.fn();
  return { ...show(<IncomeHistory accounts={accounts} today="2026-11-20" onRemove={onRemove} />), onRemove };
};

describe('income history', () => {
  it('says how income grew, and why', () => {
    setup([account(history)]);
    expect(pageText()).toContain('from $20.00 in Oct 2026 to $33.00 in Nov 2026 (65.0%)');
    expect(pageText()).toContain('Dividend raises and cuts: +$2.00. Buying and selling: +$11.00.');
    expect(screen.getByRole('row', { name: /^Nov 2026/ }).textContent).toBe('Nov 2026$33.00+$13.00+$2.00+$11.00$1,600.00');
  });

  it('removes a past month after asking, but not this one', async () => {
    const { user, onRemove } = setup([account(history)]);
    expect(screen.queryByRole('button', { name: 'Remove Nov 2026' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove Oct 2026' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledWith('2026-10');
  });

  it('explains a first month, an empty record and a potential portfolio', () => {
    setup([account(history.slice(0, 1))]);
    expect(pageText()).toContain('Only Oct 2026 is recorded so far, at $20.00');
    setup([account([])]);
    expect(pageText()).toContain('Nothing recorded yet.');
    setup([]);
    expect(pageText()).toContain('History is kept for current portfolios only.');
  });
});
