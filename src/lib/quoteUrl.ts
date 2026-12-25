import { SYMBOL_PATTERN } from './csv';

/** Yahoo Finance page for a symbol, or nothing if it does not look like a ticker. */
export function quoteUrl(symbol: string) {
  if (!SYMBOL_PATTERN.test(symbol)) return undefined;
  // Yahoo writes share classes with a hyphen (BRK-B); other suffixes name an exchange and keep their dot.
  return `https://finance.yahoo.com/quote/${symbol.replace(/[./]([ABCK])$/, '-$1')}`;
}
