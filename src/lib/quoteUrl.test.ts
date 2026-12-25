import { describe, expect, it } from 'vitest';
import { quoteUrl } from './quoteUrl';

describe('quoteUrl', () => {
  it('links to the quote page', () => {
    expect(quoteUrl('SCHD')).toBe('https://finance.yahoo.com/quote/SCHD');
  });

  it('writes share classes the way Yahoo does', () => {
    expect(quoteUrl('BRK.B')).toBe('https://finance.yahoo.com/quote/BRK-B');
    expect(quoteUrl('BF/B')).toBe('https://finance.yahoo.com/quote/BF-B');
    expect(quoteUrl('VOD.L')).toBe('https://finance.yahoo.com/quote/VOD.L');
  });

  it('gives no link for what is not a ticker', () => {
    expect(quoteUrl('n/a ')).toBeUndefined();
    expect(quoteUrl('')).toBeUndefined();
  });
});
