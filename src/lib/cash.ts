// Money market funds hold $1.00 a share. They are treated as cash: the amount is
// the share count, and the yield is stored as the annual dividend per $1.
const KNOWN = new Set(['SPAXX', 'FDRXX', 'FZFXX', 'SPRXX', 'FZDXX', 'FDLXX', 'FCASH', 'VMFXX', 'VUSXX', 'SWVXX', 'SNVXX']);

/** Fidelity writes the core position as "SPAXX**". */
export const cleanSymbol = (raw: string) => raw.trim().toUpperCase().replace(/\*+$/, '');

export function isMoneyMarket(rawSymbol: string, name = '', price?: number) {
  if (/\*\*$/.test(rawSymbol.trim()) || KNOWN.has(cleanSymbol(rawSymbol))) return true;
  // Some money market ETFs trade near $100, so a name alone is not enough.
  return /money market/i.test(name) && (price === undefined || price === 1);
}
