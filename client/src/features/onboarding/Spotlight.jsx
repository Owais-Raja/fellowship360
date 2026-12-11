import { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { EASE, dur } from '../../lib/motion.js';
import { spotlightRect } from './placement.js';

const RADIUS = 12;

/**
 * The dimmed page with a window cut around the current target. The window slides to the next target
 * (200 ms, the app's one easing); under reduced motion it jumps. The layer also swallows clicks, so the page
 * underneath cannot be changed (or left) by accident while the tour explains it.
 * With no `rect` the whole page is dimmed (a step that is about the page as a whole).
 */
export function Spotlight({ rect }) {
  const id = useId();
  const reduce = useReducedMotion();
  const hole = rect ? spotlightRect(rect) : null;
  const transition = reduce ? { duration: 0 } : { duration: dur.base, ease: EASE };
  return (
    <div data-testid="tour-backdrop" className="fixed inset-0 z-[60]" onClick={(event) => event.stopPropagation()}>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
        <defs>
          <mask id={id}>
            <rect width="100%" height="100%" fill="white" />
            {hole ? (
              <motion.rect
                rx={RADIUS} fill="black" initial={false}
                animate={{ x: hole.left, y: hole.top, width: hole.width, height: hole.height }}
                transition={transition}
              />
            ) : null}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgb(27 36 32 / 0.6)" mask={`url(#${id})`} />
        {hole ? (
          <motion.rect
            rx={RADIUS} fill="none" stroke="white" strokeOpacity="0.9" strokeWidth="2" initial={false}
            animate={{ x: hole.left, y: hole.top, width: hole.width, height: hole.height }}
            transition={transition}
          />
        ) : null}
      </svg>
    </div>
  );
}
