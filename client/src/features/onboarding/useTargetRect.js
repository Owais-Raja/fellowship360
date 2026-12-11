import { useEffect, useState } from 'react';
import { findTarget } from './targets.js';

const same = (a, b) => a && b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

/**
 * Follows a target's box on screen: scrolling, resizing, a page that finishes animating in, or the page
 * re-drawing the element. One box read per frame while a step is open (cheap), state changes only when it moved.
 * `onLost` runs once if the element is gone for good (about half a second of nothing to point at).
 */
export function useTargetRect(resolved, targets, onLost) {
  const [rect, setRect] = useState(null);
  useEffect(() => {
    if (!resolved?.element) { setRect(null); return undefined; }
    let element = resolved.element;
    let frameId = 0;
    let lostSince = 0;
    let lastRect = null;
    const tick = (time) => {
      if (!element.isConnected) {
        // The page may have drawn the element again: look it up by its selector.
        const again = findTarget(targets);
        if (again) { element = again.element; lostSince = 0; } else { lostSince ||= time; }
        if (lostSince && time - lostSince > 500) { onLost?.(); return; }
      }
      if (element.isConnected) {
        const box = element.getBoundingClientRect();
        const next = { top: box.top, left: box.left, width: box.width, height: box.height };
        if (!same(next, lastRect)) { lastRect = next; setRect(next); }
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [resolved, targets, onLost]);
  return rect;
}
