type Group = { name: string; tabs: [value: string, label: string][] };

/** The views, gathered under four headings. */
export const GROUPS: Group[] = [
  { name: 'Overview', tabs: [['overview', 'Overview']] },
  {
    name: 'Holdings',
    tabs: [
      ['portfolio', 'Portfolio'],
      ['gains', 'Gain and loss'],
      ['exposure', 'What you own'],
      ['categories', 'Categories'],
      ['data', 'Data'],
    ],
  },
  {
    name: 'Planning',
    tabs: [
      ['plan', 'Plan'],
      ['whatif', 'Yield what-if'],
      ['add', 'Add money'],
      ['projections', 'Projections'],
    ],
  },
  {
    name: 'Analysis',
    tabs: [
      ['calendar', 'Income calendar'],
      ['history', 'Income history'],
      ['sources', 'Income sources'],
      ['dividends', 'Dividends'],
      ['risk', 'Risk'],
      ['stress', 'Stress test'],
      ['compare', 'Compare'],
    ],
  },
];

/** What an address such as "#dividends/<portfolio id>" asks for. Nothing unless it names a view. */
export function readHash(hash: string): { tab?: string; portfolio?: string } {
  const [name, portfolio] = hash.slice(1).split('/');
  const tab = GROUPS.flatMap((g) => g.tabs).find(([value]) => value === name)?.[0];
  return tab ? { tab, portfolio: portfolio || undefined } : {};
}

export const hashFor = (tab: string | null, portfolio?: string) => `#${tab}${portfolio ? `/${portfolio}` : ''}`;

export const groupOf = (tab: string | null) => GROUPS.find((g) => g.tabs.some(([value]) => value === tab)) ?? GROUPS[0];
