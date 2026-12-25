export const CATEGORIES = {
  us: 'US stocks',
  dividend: 'Dividend stocks',
  intl: 'International stocks',
  reit: 'Real estate',
  bonds: 'Bonds',
  cash: 'Cash and T-bills',
} as const;

export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

const BY_CATEGORY: Record<Exclude<Category, 'cash'> | 'cash', string> = {
  us: 'VTI VOO IVV SPY SPLG SCHB SCHX ITOT FELC FELG FELV ONEQ QQQ QQQM VUG VTV SCHG VO VB IJH IJR AVUV FXAIX FSKAX FZROX FNILX VFIAX VTSAX SWPPX SWTSX',
  dividend: 'SCHD VYM VIG DGRO DVY HDV SPYD SPHD NOBL SDY DGRW FDVV FDRR JEPI JEPQ DIVO VDIGX',
  intl: 'VXUS VEA VWO IXUS IEFA IEMG SCHF SCHY SCHE VYMI VIGI IDV FIDI FENI FTIHX FSPSX FZILX VTIAX',
  reit: 'VNQ SCHH XLRE IYR VNQI O FREL FSRNX',
  bonds: 'BND AGG BNDX SCHZ VGIT VGSH VCIT VCSH TLT IEF SHY LQD HYG TIP VTIP MUB FXNAX FBND VBTLX',
  cash: 'SGOV BIL USFR TFLO',
};
const EXAMPLES_BY_SYMBOL = new Map(
  Object.entries(BY_CATEGORY).flatMap(([c, symbols]) => symbols.split(' ').map((s) => [s, c as Category] as const)),
);

// "O" is a company (Realty Income), listed above only for its category.
export const isKnownFund = (symbol: string) => symbol !== 'O' && EXAMPLES_BY_SYMBOL.has(symbol);

export const KNOWN_SYMBOLS = [...EXAMPLES_BY_SYMBOL.keys()];

/** Fidelity's ETFs by category, plus its money market fund. */
const FIDELITY: Record<Category, string[]> = {
  us: ['FELC', 'ONEQ'],
  dividend: ['FDVV'],
  intl: ['FIDI', 'FENI'],
  reit: ['FREL'],
  bonds: ['FBND'],
  cash: ['SPAXX'],
};

export function examplesFor(category: Category, provider: 'any' | 'fidelity' = 'any') {
  if (provider !== 'fidelity') return EXAMPLES[category];
  return [...new Set([...FIDELITY[category], ...EXAMPLES[category]])];
}

/** A few widely held funds to start from. They are examples, not recommendations. */
export const EXAMPLES: Record<Category, string[]> = {
  us: ['VTI', 'VOO', 'FSKAX'],
  dividend: ['SCHD', 'VYM', 'DGRO'],
  intl: ['VXUS', 'VYMI', 'FTIHX'],
  reit: ['VNQ', 'SCHH'],
  bonds: ['BND', 'AGG', 'FXNAX'],
  cash: ['SPAXX', 'SGOV'],
};

/** Rough yields (%) used only when you have no figure for a fund. */
export const ASSUMED_YIELD: Record<Category, number> = {
  us: 1.2,
  dividend: 3.3,
  intl: 2.8,
  reit: 3.8,
  bonds: 3.8,
  cash: 3.5,
};

/** The user's choice, else what is known about the symbol. */
export function categoryOf(h: { symbol: string; cash?: boolean; category?: Category }): Category | undefined {
  return h.category ?? (h.cash ? 'cash' : EXAMPLES_BY_SYMBOL.get(h.symbol));
}
