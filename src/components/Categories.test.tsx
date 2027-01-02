// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../test/fakeApi';
import { holding, pageText, savedCache, show, useKeys } from '../test/render';
import Categories from './Categories';

afterEach(() => vi.unstubAllGlobals());

const list = [holding('VTI', 1, 100), holding('TSM', 1, 100), holding('ODD', 1, 100, 0, { stock: false })];
const select = (symbol: string) => screen.getByRole('combobox', { name: `Category for ${symbol}` }) as HTMLSelectElement;

describe('categories view', () => {
  it('lists what is left to review, and saves your choice', async () => {
    const onCategory = vi.fn();
    const { user } = show(<Categories holdings={list} onCategory={onCategory} onSettings={() => {}} />);
    expect(pageText()).toContain('2 of 3 holdings are not categorized');
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['TSM', 'ODD']);
    expect(select('TSM').selectedOptions[0].textContent).toBe('Automatic: US stocks');
    expect(select('ODD').selectedOptions[0].textContent).toBe('Automatic: none');
    expect(screen.getByRole('button', { name: 'Look up categories' })).toHaveProperty('disabled', true);

    await user.selectOptions(select('ODD'), 'bonds');
    expect(onCategory).toHaveBeenCalledWith('ODD', 'bonds');
    await user.click(screen.getByRole('radio', { name: 'All' }));
    expect(within(screen.getByRole('table')).getAllByRole('rowheader')).toHaveLength(3);
  });

  it('asks Massive about each unclassified symbol', async () => {
    useKeys({ massive: true });
    const calls = fakeApi();
    const { user } = show(<Categories holdings={list} onCategory={() => {}} onSettings={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Look up categories' }));
    await waitFor(() => expect(pageText()).toContain('Done.'));
    expect(calls).toEqual(['massive:ticker:TSM', 'massive:ticker:ODD']);
    expect(savedCache().TSM.details).toEqual({ type: 'ADRC', name: 'TSM' });
  });
});
