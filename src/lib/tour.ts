// The walkthrough: its steps, its example portfolio, and where to write and draw.
import type { AppData, Holding, Snapshot } from './types';

export interface Target {
  selector: string;
  /** Narrows the matches to the one containing this. */
  text?: string;
}

export interface Note {
  text: string;
  target: Target;
}

export interface Step {
  title: string;
  body: string[];
  tab: string;
  notes: Note[];
}

const panel = '[role="tabpanel"]';

export const STEPS: Step[] = [
  {
    title: 'Welcome',
    tab: 'portfolio',
    body: [
      'This tour uses a made-up example portfolio. Yours is put away safely and comes back when you finish.',
      'Use Next and Back, or the arrow keys.',
    ],
    notes: [{ text: 'your accounts and ideas live here', target: { selector: '[data-tour="picker"] select' } }],
  },
  {
    title: 'Four places to look',
    tab: 'portfolio',
    body: ['Everything is grouped under Overview, Holdings, Planning and Analysis. Each group has its own tabs below.'],
    notes: [{ text: 'start here', target: { selector: '[data-tour="sections"]' } }],
  },
  {
    title: 'Put in what you own',
    tab: 'portfolio',
    body: ['Type holdings one at a time, or load the positions file you export from your broker. It is read in your browser.'],
    notes: [
      { text: 'add one by hand...', target: { selector: `${panel} button`, text: 'Add holding' } },
      { text: '...or bring them all in', target: { selector: `${panel} button`, text: 'Choose CSV file' } },
    ],
  },
  {
    title: 'What needs a look',
    tab: 'overview',
    body: ['The Overview checks dividends, your target mix, risk, overlap and fees, and puts anything worth a look first.'],
    notes: [{ text: 'worst news first', target: { selector: '[data-tour="checks"]' } }],
  },
  {
    title: 'What you have made',
    tab: 'gains',
    body: ['Gain or loss against your average cost, and the dividend yield on what you actually paid.'],
    notes: [{ text: 'yield on what you paid', target: { selector: `${panel} p`, text: 'Yield on cost' } }],
  },
  {
    title: 'Where the income comes from',
    tab: 'sources',
    body: ['A portfolio can look spread out while its income rests on a few names. Try the buttons after the tour.'],
    notes: [{ text: 'what if the big ones cut?', target: { selector: `${panel} h2`, text: 'biggest payers' } }],
  },
  {
    title: 'Is the income growing?',
    tab: 'history',
    body: ['Each month you open the app it keeps a record, and splits the change into dividend raises and your own buying.'],
    notes: [{ text: 'raises vs. new money', target: { selector: `${panel} h2`, text: 'Income history' } }],
  },
  {
    title: 'Could you live with it?',
    tab: 'stress',
    body: ['Apply a bear market or a rate change and see what happens to your value and income.'],
    notes: [{ text: 'pick a bad day', target: { selector: `${panel} select` } }],
  },
  {
    title: 'Aim for an income',
    tab: 'whatif',
    body: ['Move balances around, or let the app suggest them, until you reach the yield or income you want.'],
    notes: [{ text: 'try numbers here', target: { selector: `${panel} input` } }],
  },
  {
    title: 'Keys and backups',
    tab: 'portfolio',
    body: [
      'Settings holds the theme, your free API keys for prices and dividends, and backups. Your data lives only in this browser, so download a backup now and then.',
      'You can take this tour again from there.',
    ],
    notes: [{ text: 'that is all - have a look!', target: { selector: '[data-tour="settings"]' } }],
  },
];

/** Made-up figures, so every view in the tour has something to show. */
export function exampleData(now = new Date()): AppData {
  const h = (symbol: string, shares: number, price: number, annualDividend: number, costPerShare: number, more: Partial<Holding> = {}) => ({
    id: `tour-${symbol}`,
    symbol,
    shares,
    price,
    annualDividend,
    costPerShare,
    ...more,
  });
  const holdings: Holding[] = [
    h('VTI', 40, 300, 3.8, 210),
    h('SCHD', 500, 28, 1.06, 25),
    h('KO', 80, 62, 2.04, 48),
    h('BND', 60, 72, 2.8, 76),
    h('SPAXX', 3000, 1, 0.04, 1, { cash: true }),
  ];
  const history: Snapshot[] = [4, 3, 2, 1].map((ago) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - ago, 15)).toISOString().slice(0, 10);
    return {
      date,
      value: 35000 - ago * 1500,
      holdings: holdings.map((x) => [x.symbol, x.symbol === 'SCHD' ? x.shares - ago * 40 : x.shares, x.annualDividend!]),
    };
  });
  return {
    version: 1,
    profile: { incomeTarget: 250 },
    portfolios: [{ id: 'tour', name: 'Example portfolio', kind: 'current', updatedAt: '', holdings, history }],
  };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Where to write beside a target: on screen, and covering as little as it can. */
export function placeNote(target: Box, size: { w: number; h: number }, view: { w: number; h: number }, avoid: Box[]): Box {
  const { w, h } = size;
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  // Lean toward the middle of the screen.
  const lean = cx < view.w / 2 ? 70 : -70;
  const spots = [
    [cx + lean - w / 2, target.y + target.h + 60],
    [cx + lean - w / 2, target.y - h - 60],
    [target.x + target.w + 70, cy - h / 2 + 20],
    [target.x - w - 70, cy - h / 2 + 20],
    [cx - lean - w / 2, target.y + target.h + 60],
    [cx - lean - w / 2, target.y - h - 60],
  ];
  const boxes = spots.map(([x, y]) => ({
    x: Math.min(Math.max(x, 8), view.w - w - 8),
    y: Math.min(Math.max(y, 8), view.h - h - 8),
    w,
    h,
  }));
  const cost = (box: Box) => [target, ...avoid].reduce((sum, other) => sum + overlap(box, other), 0);
  return boxes.reduce((best, box) => (cost(box) < cost(best) ? box : best));
}

const wobble = (i: number) => Math.sin(i * 12.9898) * 3;

/** How far down to scroll so the targets show, together if they fit above the card. */
export function scrollFor(targets: Box[], viewHeight: number, scrolled: number) {
  const top = Math.min(...targets.map((t) => t.y));
  const bottom = Math.max(...targets.map((t) => t.y + t.h));
  const first = targets[0].y;
  const together = targets.length > 1 && bottom - top <= viewHeight * 0.83;
  // One target goes well down, clear of any totals bar stuck to the top.
  return Math.max(scrolled + (together ? top - viewHeight * 0.15 : first - viewHeight * 0.3), 0);
}

/** The page fades, except around what is being pointed at. */
export function washPath(view: { w: number; h: number }, holes: Box[]) {
  const hole = ({ x, y, w, h }: Box) => {
    const [l, t, width, height, r] = [x - 14, y - 12, w + 28, h + 24, 16];
    return `M ${l + r} ${t} h ${width - 2 * r} a ${r} ${r} 0 0 1 ${r} ${r} v ${height - 2 * r} a ${r} ${r} 0 0 1 ${-r} ${r} h ${2 * r - width} a ${r} ${r} 0 0 1 ${-r} ${-r} v ${2 * r - height} a ${r} ${r} 0 0 1 ${r} ${-r} Z`;
  };
  return `M 0 0 H ${view.w} V ${view.h} H 0 Z ${holes.map(hole).join(' ')}`;
}

/** A hand-drawn loop around a box. */
export function ringPath({ x, y, w, h }: Box) {
  const rx = w / 2 + 12;
  const ry = h / 2 + 10;
  // Slightly squared, so wide buttons are not lost in a long oval, and overlapping its start.
  const points = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 12) * 2 * Math.PI - 2.4;
    const square = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6;
    return [x + w / 2 + square(Math.cos(a)) * (rx + wobble(i)), y + h / 2 + square(Math.sin(a)) * (ry + wobble(i + 7))];
  });
  const mid = (a: number[], b: number[]) => `${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`;
  return `M ${mid(points[0], points[1])} ${points
    .slice(1, -1)
    .map((p, i) => `Q ${p[0]} ${p[1]} ${mid(p, points[i + 2])}`)
    .join(' ')}`;
}

/** The point on a box's edge, pushed out by a gap, on the way to another point. */
function edge(box: Box, toward: { x: number; y: number }, gap: number) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  const scale = Math.min((box.w / 2 + gap) / Math.abs(dx || 0.001), (box.h / 2 + gap) / Math.abs(dy || 0.001));
  return { x: cx + dx * scale, y: cy + dy * scale };
}

/** A curved arrow from a note to its target: the line, then the head. */
export function arrowPaths(note: Box, target: Box) {
  const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const from = edge(note, centre(target), 6);
  const to = edge(target, centre(note), 18);
  const bend = { x: (from.x + to.x) / 2 - (to.y - from.y) * 0.25, y: (from.y + to.y) / 2 + (to.x - from.x) * 0.25 };
  const angle = Math.atan2(to.y - bend.y, to.x - bend.x);
  const barb = (turn: number) => `${to.x - 12 * Math.cos(angle + turn)} ${to.y - 12 * Math.sin(angle + turn)}`;
  return {
    shaft: `M ${from.x} ${from.y} Q ${bend.x} ${bend.y} ${to.x} ${to.y}`,
    head: `M ${barb(0.45)} L ${to.x} ${to.y} L ${barb(-0.45)}`,
  };
}
