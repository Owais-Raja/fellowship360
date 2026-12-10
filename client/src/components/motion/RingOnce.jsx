import { motion } from 'framer-motion';
import { EASE } from '../../lib/motion.js';

/**
 * A single expanding ring around its parent, played once when it mounts, then at rest.
 * Used when something needs the reader's action (a flagged tile, a field an officer asked about).
 * The meaning is always carried by a word and an icon too; this only draws the eye once.
 * The parent must be `relative` and must not clip overflow.
 */
export function RingOnce({ radius = 'rounded-xl', delay = 0, duration = 0.9, color = '154 91 0' }) {
  return (
    <motion.span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${radius}`}
      initial={{ boxShadow: `0 0 0 0 rgb(${color} / 0.45)` }}
      animate={{ boxShadow: `0 0 0 10px rgb(${color} / 0)` }}
      transition={{ duration, delay, ease: EASE }}
    />
  );
}
