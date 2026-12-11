import { describe, expect, it } from 'vitest';
import { computePlacement, spotlightRect } from '../placement.js';

const viewport = { width: 1000, height: 700 };
const size = { width: 360, height: 180 };
const inside = (p) => p.left >= 12 && p.top >= 12 && p.left + size.width <= viewport.width - 12 && p.top + size.height <= viewport.height - 12;
const overlaps = (p, t) => p.left < t.left + t.width && p.left + size.width > t.left && p.top < t.top + t.height && p.top + size.height > t.top;

describe('tour card placement', () => {
  it('goes below the target when there is room, with the arrow under its centre', () => {
    const target = { top: 100, left: 300, width: 200, height: 60 };
    const p = computePlacement({ target, size, viewport });
    expect(p.side).toBe('bottom');
    expect(p.top).toBe(160 + 14);
    expect(inside(p)).toBe(true);
    expect(p.left + p.arrowOffset).toBeCloseTo(400, 0);
  });

  it('flips above when the target is near the bottom', () => {
    const p = computePlacement({ target: { top: 600, left: 300, width: 200, height: 60 }, size, viewport });
    expect(p.side).toBe('top');
    expect(inside(p)).toBe(true);
  });

  it('never overflows the viewport, even for a target at a corner', () => {
    for (const target of [
      { top: 0, left: 0, width: 80, height: 40 },
      { top: 660, left: 940, width: 60, height: 40 },
      { top: 0, left: 940, width: 60, height: 40 }
    ]) {
      const p = computePlacement({ target, size, viewport });
      expect(inside(p)).toBe(true);
      expect(overlaps(p, target)).toBe(false);
    }
  });

  it('uses the side with most room for a target that fills the screen, and stays on screen', () => {
    const p = computePlacement({ target: { top: 20, left: 20, width: 960, height: 660 }, size, viewport });
    expect(inside(p)).toBe(true);
    expect(p.arrowOffset).toBeNull();
  });

  it('centres the card when a step has no target', () => {
    const p = computePlacement({ target: null, size, viewport });
    expect(p).toMatchObject({ side: 'center', left: 320, top: 260, arrowOffset: null });
  });

  it('respects a preferred side that fits', () => {
    const p = computePlacement({ target: { top: 300, left: 450, width: 100, height: 60 }, size, viewport, preferred: 'right' });
    expect(p.side).toBe('right');
  });

  it('grows the spotlight by its padding', () => {
    expect(spotlightRect({ top: 10, left: 10, width: 100, height: 50 }, 8)).toEqual({ top: 2, left: 2, width: 116, height: 66 });
  });
});
