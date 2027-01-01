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
  us: 'VTI VOO IVV SPY SPLG SCHB SCHX ITOT FELC FELG FELV ONEQ QQQ QQQM VUG VTV SCHG SPTM SPYM VO VB IJH IJR AVUV FXAIX FSKAX FZROX FNILX VFIAX VTSAX SWPPX SWTSX',
  dividend: 'SCHD VYM VIG DGRO DVY HDV SPYD SPHD NOBL SDY DGRW FDVV FDRR JEPI JEPQ DIVO VDIGX',
  intl: 'VXUS VEA VWO IXUS IEFA IEMG SCHF SCHY SCHE VYMI VIGI IDV SPDW FIDI FENI FTIHX FSPSX FZILX VTIAX',
  reit: 'VNQ SCHH XLRE IYR VNQI O FREL FSRNX RWR',
  bonds: 'BND AGG BNDX SCHZ VGIT VGSH VCIT VCSH TLT IEF SHY LQD HYG TIP VTIP MUB SPAB FXNAX FBND VBTLX',
  cash: 'SGOV BIL USFR TFLO VMFXX VUSXX SWVXX',
};
const EXAMPLES_BY_SYMBOL = new Map(
  Object.entries(BY_CATEGORY).flatMap(([c, symbols]) => symbols.split(' ').map((s) => [s, c as Category] as const)),
);

// "O" is a company (Realty Income), listed above only for its category.
export const isKnownFund = (symbol: string) => symbol !== 'O' && EXAMPLES_BY_SYMBOL.has(symbol);

export const KNOWN_SYMBOLS = [...EXAMPLES_BY_SYMBOL.keys()];

/** Each fund family's own funds by category, first choice first. */
export const PROVIDERS = {
  fidelity: {
    label: 'Fidelity',
    note: 'FELC, FENI and FBND are actively managed and can cost more than index funds. Fidelity has no total US market ETF.',
    funds: { us: ['FELC', 'ONEQ'], dividend: ['FDVV'], intl: ['FIDI', 'FENI'], reit: ['FREL'], bonds: ['FBND'], cash: ['SPAXX'] },
  },
  vanguard: {
    label: 'Vanguard',
    note: 'VMFXX and VUSXX are money market mutual funds.',
    funds: { us: ['VTI', 'VOO'], dividend: ['VYM', 'VIG'], intl: ['VXUS', 'VYMI'], reit: ['VNQ'], bonds: ['BND'], cash: ['VMFXX', 'VUSXX'] },
  },
  schwab: {
    label: 'Schwab',
    note: 'SWVXX is a money market mutual fund.',
    funds: { us: ['SCHB', 'SCHX'], dividend: ['SCHD'], intl: ['SCHF', 'SCHY'], reit: ['SCHH'], bonds: ['SCHZ'], cash: ['SWVXX'] },
  },
  ishares: {
    label: 'iShares (BlackRock)',
    note: 'IXUS and IDV hold stocks outside the US; SGOV holds short Treasury bills.',
    funds: { us: ['ITOT', 'IVV'], dividend: ['DGRO', 'HDV', 'DVY'], intl: ['IXUS', 'IDV'], reit: ['IYR'], bonds: ['AGG'], cash: ['SGOV'] },
  },
  spdr: {
    label: 'SPDR (State Street)',
    note: 'SPDW covers developed markets only, without emerging ones.',
    funds: { us: ['SPTM'], dividend: ['SDY', 'SPYD'], intl: ['SPDW'], reit: ['RWR', 'XLRE'], bonds: ['SPAB'], cash: ['BIL'] },
  },
} satisfies Record<string, { label: string; note: string; funds: Record<Category, string[]> }>;

export type Provider = 'any' | keyof typeof PROVIDERS;
export const PROVIDER_OPTIONS: { value: Provider; label: string }[] = [
  { value: 'any', label: 'Any provider' },
  ...Object.entries(PROVIDERS).map(([value, p]) => ({ value: value as Provider, label: p.label })),
];

/** A saved choice this version does not know counts as no preference. */
const familyOf = (provider: Provider) => (provider !== 'any' && provider in PROVIDERS ? PROVIDERS[provider] : undefined);
export const providerNote = (provider: Provider) => familyOf(provider)?.note;

export function examplesFor(category: Category, provider: Provider = 'any') {
  const family = familyOf(provider);
  if (!family) return EXAMPLES[category];
  return [...new Set([...family.funds[category], ...EXAMPLES[category]])];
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
