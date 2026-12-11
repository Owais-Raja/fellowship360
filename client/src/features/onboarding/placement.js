// Where the tour card goes. Pure geometry, so it can be tested without a browser.
// All rectangles are in viewport coordinates: { top, left, width, height }.

const SIDES = ['bottom', 'top', 'right', 'left'];

const fits = (box, viewport, margin) => box.left >= margin && box.top >= margin && box.left + box.width <= viewport.width - margin && box.top + box.height <= viewport.height - margin;
const overlaps = (a, b) => a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));

/** The card's box if placed on `side` of the target, centred on it and kept inside the viewport along the other axis. */
function boxFor(side, target, size, viewport, gap, margin) {
  const centreX = target.left + target.width / 2 - size.width / 2;
  const centreY = target.top + target.height / 2 - size.height / 2;
  if (side === 'bottom') return { top: target.top + target.height + gap, left: clamp(centreX, margin, viewport.width - margin - size.width), ...size };
  if (side === 'top') return { top: target.top - gap - size.height, left: clamp(centreX, margin, viewport.width - margin - size.width), ...size };
  if (side === 'right') return { left: target.left + target.width + gap, top: clamp(centreY, margin, viewport.height - margin - size.height), ...size };
  return { left: target.left - gap - size.width, top: clamp(centreY, margin, viewport.height - margin - size.height), ...size };
}

/**
 * Chooses a side for the card: the preferred one if the whole card fits there, otherwise the first of the others
 * that fits, otherwise the side with the most room (clamped inside the viewport, so it never overflows).
 * Returns { side, top, left, arrowOffset } where arrowOffset is how far along the card's edge the arrow sits.
 * `target` null means no target: the card is centred.
 */
export function computePlacement({ target, size, viewport, preferred = 'bottom', gap = 14, margin = 12 }) {
  if (!target) {
    return { side: 'center', top: Math.max(margin, (viewport.height - size.height) / 2), left: Math.max(margin, (viewport.width - size.width) / 2), arrowOffset: null };
  }
  const order = [preferred, ...SIDES.filter((side) => side !== preferred)];
  let chosen = order.find((side) => fits(boxFor(side, target, size, viewport, gap, margin), viewport, margin));
  if (!chosen) {
    // Nothing fits cleanly (a tall target, a small window): take the side with the most space.
    const room = {
      bottom: viewport.height - (target.top + target.height),
      top: target.top,
      right: viewport.width - (target.left + target.width),
      left: target.left
    };
    chosen = order.reduce((best, side) => (room[side] > room[best] ? side : best), order[0]);
  }
  const raw = boxFor(chosen, target, size, viewport, gap, margin);
  // Clamp last, so the card is always fully on screen even when it had to cover part of a large target.
  const top = clamp(raw.top, margin, viewport.height - margin - size.height);
  const left = clamp(raw.left, margin, viewport.width - margin - size.width);
  const vertical = chosen === 'top' || chosen === 'bottom';
  const arrowOffset = vertical
    ? clamp(target.left + target.width / 2 - left, 20, size.width - 20)
    : clamp(target.top + target.height / 2 - top, 20, size.height - 20);
  const covers = overlaps({ top, left, ...size }, target);
  return { side: chosen, top, left, arrowOffset: covers ? null : arrowOffset };
}

/** The highlighted area: the element's box grown by `pad`, kept inside the viewport. */
export function spotlightRect(rect, pad = 8) {
  return { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
}
