import { describe, expect, it } from 'vitest';
import { GROUPS } from './navigation';
import { parseData } from './storage';
import { arrowPaths, exampleData, placeNote, ringPath, scrollFor, STEPS, washPath } from './tour';

const view = { w: 1000, h: 800 };
const size = { w: 190, h: 60 };
const inside = (b: { x: number; y: number; w: number; h: number }) => b.x >= 0 && b.y >= 0 && b.x + b.w <= view.w && b.y + b.h <= view.h;

describe('tour', () => {
  it('visits only views that exist', () => {
    const tabs = GROUPS.flatMap((g) => g.tabs.map(([value]) => value));
    for (const step of STEPS) expect(tabs).toContain(step.tab);
  });

  it('builds an example the app accepts', () => {
    const data = exampleData(new Date('2027-01-10T00:00:00Z'));
    expect(parseData(JSON.stringify(data)).portfolios[0].history!.map((s) => s.date)).toEqual([
      '2026-09-15', '2026-10-15', '2026-11-15', '2026-12-15',
    ]);
  });

  it('writes on screen, clear of the target and what else is there', () => {
    const target = { x: 100, y: 100, w: 80, h: 30 };
    const below = placeNote(target, size, view, []);
    expect(below.y).toBeGreaterThan(130);
    const moved = placeNote(target, size, view, [below]);
    expect(moved).not.toEqual(below);
    for (const corner of [{ x: 0, y: 0, w: 40, h: 20 }, { x: 960, y: 780, w: 40, h: 20 }]) {
      expect(inside(placeNote(corner, size, view, []))).toBe(true);
    }
  });

  it('draws rings, arrows and the faded page', () => {
    const target = { x: 100, y: 100, w: 80, h: 30 };
    expect(ringPath(target)).toMatch(/^M [\d. -]+ Q /);
    const arrow = arrowPaths({ x: 200, y: 200, w: 190, h: 60 }, target);
    expect(arrow.shaft + arrow.head).not.toContain('NaN');
    // Straight below, where one direction is zero.
    expect(arrowPaths({ x: 100, y: 300, w: 80, h: 30 }, target).shaft).not.toContain('NaN');
    expect(washPath(view, [target]).match(/Z/g)).toHaveLength(2);
  });

  it('scrolls to show the targets together when they fit', () => {
    const at = (y: number) => ({ x: 0, y, w: 10, h: 20 });
    expect(scrollFor([at(700), at(600)], 800, 0)).toBe(600 - 120);
    expect(scrollFor([at(700), at(2000)], 800, 100)).toBe(800 - 240);
    expect(scrollFor([at(50)], 800, 0)).toBe(0);
  });
});
