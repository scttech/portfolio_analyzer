// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { cents, percent } from '../format';
import { show } from '../test/render';
import StatBar from './StatBar';

describe('headline figures', () => {
  it('shows each figure with its note', () => {
    show(<StatBar cols={2} role="status" stats={[{ label: 'Yield', value: '2.00%', note: 'now 1.00%' }]} />);
    for (const text of ['Yield', '2.00%', 'now 1.00%']) expect(within(screen.getByRole('status')).getByText(text)).toBeTruthy();
  });
});

describe('number formats', () => {
  it('writes fractions as percentages and rounds to cents', () => {
    expect([percent(0.035), percent(0.035, 2), percent(0.354, 0), percent(undefined)]).toEqual(['3.5%', '3.50%', '35%', '—']);
    expect(cents(1.005001)).toBe(1.01);
  });
});
