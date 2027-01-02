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
  us: 'VTI VOO IVV SPY SPLG SCHB SCHX ITOT FELC FELG FELV ONEQ QQQ QQQM VUG VTV SCHG SPTM SPYM VO VB IJH IJR AVUV FTEC FHLC FNCL FDIS FCOM FIDU FSTA FENY FUTY FMAT VGT VHT VFH VCR VOX VIS VDC VDE VPU VAW XLK XLV XLF XLY XLC XLI XLP XLE XLU XLB IYW IYH IYF IYC IYZ IYJ IYK IYE IDU IYM FXAIX FSKAX FZROX FNILX VFIAX VTSAX SWPPX SWTSX',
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

const FUND_NAME = /\b(etf|etn|fund|fd|ishares|vanguard|spdr|proshares|wisdomtree|vaneck|global x)\b/i;

/** How brokers mark the US-traded shares of a company based elsewhere. */
const FOREIGN_SHARES = /\b(adr|adrs|ads)\b/i;

interface Classed {
  symbol: string;
  name?: string;
  cash?: boolean;
  category?: Category;
  stock?: boolean;
  found?: Category;
  foundStock?: boolean;
  /** Not looked at; allowed so a whole holding can be passed in. */
  id?: string;
  shares?: number;
}

/** Your answer, else what a lookup found, else a guess: anything not recognizably a fund or cash. */
export function isStock(h: Classed) {
  const known = h.stock ?? h.foundStock;
  if (known !== undefined) return known;
  // Five-letter symbols ending in X are mutual funds.
  return !(h.cash || isKnownFund(h.symbol) || /^[A-Z]{4}X$/.test(h.symbol) || FUND_NAME.test(h.name ?? ''));
}

/**
 * What to do with a holding nothing else classifies. "auto" counts individual stocks as US stocks, or
 * international for depositary receipts, and leaves funds alone; "none" leaves everything alone.
 */
export type NoCategory = 'auto' | 'none' | Category;

export const NO_CATEGORY_OPTIONS: { value: NoCategory; label: string }[] = [
  { value: 'auto', label: 'Count stocks as stock, leave funds out' },
  { value: 'none', label: 'Leave them all uncategorized' },
  ...CATEGORY_KEYS.map((k) => ({ value: k, label: `Count them as ${CATEGORIES[k]}` })),
];

// Set by the app from your saved preference before it draws anything.
let noCategory: NoCategory = 'auto';
export function setNoCategory(rule: NoCategory | undefined) {
  noCategory = NO_CATEGORY_OPTIONS.some((o) => o.value === rule) ? rule! : 'auto';
}

export type CategorySource = 'you' | 'cash' | 'list' | 'lookup' | 'setting' | 'none';

export function categorize(h: Classed): { category?: Category; source: CategorySource } {
  if (h.category) return { category: h.category, source: 'you' };
  if (h.cash) return { category: 'cash', source: 'cash' };
  const listed = EXAMPLES_BY_SYMBOL.get(h.symbol);
  if (listed) return { category: listed, source: 'list' };
  if (h.found) return { category: h.found, source: 'lookup' };
  if (noCategory === 'auto') {
    if (isStock(h)) return { category: FOREIGN_SHARES.test(h.name ?? '') ? 'intl' : 'us', source: 'setting' };
  } else if (noCategory !== 'none') return { category: noCategory, source: 'setting' };
  return { source: 'none' };
}

export const categoryOf = (h: Classed): Category | undefined => categorize(h).category;
