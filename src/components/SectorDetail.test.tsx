// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../test/fakeApi';
import { pageText, show, useKeys } from '../test/render';
import SectorDetail from './SectorDetail';

afterEach(() => vi.unstubAllGlobals());

const open = () => show(<SectorDetail sector="Energy" parts={[]} value={0} owned={['XOM']} />);

describe('sector detail', () => {
  it('shows examples and says they are not ranked', () => {
    open();
    expect(pageText()).toContain('built into the app and are not ranked');
    expect(screen.getByRole('button', { name: 'Rank by weight' })).toHaveProperty('disabled', true);
  });

  it('ranks companies by their weight in the sector fund', async () => {
    useKeys({ alpha: true });
    const calls = fakeApi();
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Rank by weight' }));
    await screen.findByRole('heading', { name: 'Largest weights in XLE' });
    expect(calls).toEqual(['alpha:ETF_PROFILE:XLE']);
    const row = within(screen.getByRole('table')).getByRole('row', { name: /XOM/ });
    expect(row.textContent).toBe('1XOM (you own it)EXXON50.0%');
    expect(pageText()).toContain('is not a recommendation');
    expect(screen.queryByRole('button', { name: /ranking/ })).toBeNull();
  });
});
