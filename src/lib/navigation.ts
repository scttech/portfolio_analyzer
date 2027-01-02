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

export const groupOf = (tab: string | null) => GROUPS.find((g) => g.tabs.some(([value]) => value === tab)) ?? GROUPS[0];
