import { MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import type { MarketCache } from '../lib/market';
import type { Holding } from '../lib/types';

/** Renders with what the app wraps around every view. */
export function show(ui: ReactElement) {
  return {
    user: userEvent.setup(),
    ...render(
      <MantineProvider env="test">
        <ModalsProvider>{ui}</ModalsProvider>
      </MantineProvider>,
    ),
  };
}

export const holding = (symbol: string, shares: number, price?: number, annualDividend?: number, more: Partial<Holding> = {}): Holding => ({
  id: symbol,
  symbol,
  shares,
  price,
  annualDividend,
  ...more,
});

export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export const saveCacheFixture = (cache: MarketCache) => localStorage.setItem('portfolio-analyzer:market', JSON.stringify(cache));
export const savedCache = (): MarketCache => JSON.parse(localStorage.getItem('portfolio-analyzer:market') ?? '{}');
export const useKeys = ({ alpha = false, massive = false }) => {
  if (alpha) localStorage.setItem('portfolio-analyzer:api-key', 'test-alpha');
  if (massive) localStorage.setItem('portfolio-analyzer:massive-key', 'test-massive');
};
export const requestsMade = () => (JSON.parse(localStorage.getItem('portfolio-analyzer:requests') ?? '[]') as number[]).length;
/** The text of the whole page, for figures split across elements. */
export const pageText = () => document.body.textContent ?? '';
