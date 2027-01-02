import type { Holding, Portfolio, PortfolioKind } from './types';

export const newId = () => crypto.randomUUID();

export function newPortfolio(name: string, kind: PortfolioKind): Portfolio {
  return { id: newId(), name, kind, holdings: [], updatedAt: new Date().toISOString() };
}

/** Prepares imported holdings, keeping dividend figures the broker file does not have. */
export function prepareImport(incoming: Holding[], existing: Holding[], today: string): Holding[] {
  const before = new Map(existing.map((h) => [h.symbol, h]));
  return incoming.map((h) => {
    const old = before.get(h.symbol);
    const next = { ...h, priceAsOf: h.price === undefined ? undefined : today, category: old?.category, stock: old?.stock, found: old?.found, foundStock: old?.foundStock, sector: old?.sector };
    if (next.annualDividend !== undefined) next.dividendAsOf = today;
    if (old && (old.dividendManual || next.annualDividend === undefined)) {
      next.annualDividend = old.annualDividend;
      next.dividendManual = old.dividendManual;
      next.dividendAsOf = old.dividendAsOf;
    }
    return next;
  });
}

/** Combines two lots of one symbol, averaging cost by share count. */
export function mergeHolding(a: Holding, b: Holding): Holding {
  const shares = a.shares + b.shares;
  const costPerShare =
    a.costPerShare !== undefined && b.costPerShare !== undefined && shares > 0
      ? (a.costPerShare * a.shares + b.costPerShare * b.shares) / shares
      : undefined; // a partial average would be misleading
  const price = b.price !== undefined ? b : a;
  const dividend = b.annualDividend !== undefined ? b : a;
  const cash = a.cash || b.cash;
  return {
    id: a.id,
    ...(cash && { cash }),
    category: b.category ?? a.category,
    stock: b.stock ?? a.stock,
    found: b.found ?? a.found,
    foundStock: b.foundStock ?? a.foundStock,
    sector: b.sector ?? a.sector,
    symbol: a.symbol,
    name: b.name ?? a.name,
    shares,
    price: cash ? 1 : price.price,
    priceManual: price.priceManual,
    priceAsOf: price.priceAsOf,
    costPerShare,
    annualDividend: dividend.annualDividend,
    dividendManual: dividend.dividendManual,
    dividendAsOf: dividend.dividendAsOf,
  };
}

export function addHoldings(existing: Holding[], incoming: Holding[]): Holding[] {
  const bySymbol = new Map<string, Holding>();
  for (const h of [...existing, ...incoming]) {
    const prior = bySymbol.get(h.symbol);
    bySymbol.set(h.symbol, prior ? mergeHolding(prior, h) : h);
  }
  return [...bySymbol.values()];
}

export function summarize(holdings: Holding[]) {
  let value = 0;
  let income = 0;
  let valueWithDividend = 0;
  let missingPrice = 0;
  let missingDividend = 0;
  for (const h of holdings) {
    if (h.price === undefined) missingPrice++;
    else value += h.shares * h.price;
    if (h.annualDividend === undefined) missingDividend++;
    else {
      income += h.shares * h.annualDividend;
      if (h.price !== undefined) valueWithDividend += h.shares * h.price;
    }
  }
  // Yield only over holdings where both numbers are known.
  const pricedIncome = holdings.reduce(
    (sum, h) =>
      h.price !== undefined && h.annualDividend !== undefined ? sum + h.shares * h.annualDividend : sum,
    0,
  );
  const yieldPct = valueWithDividend > 0 ? (pricedIncome / valueWithDividend) * 100 : undefined;
  return { value, income, yieldPct, missingPrice, missingDividend };
}
