import { AnimatePresence, motion } from 'framer-motion';
import { dur, EASE } from '../../lib/motion.js';

/**
 * Shows `children` when `show` is true, opening and closing by height so nothing below
 * jumps. `overflow` is hidden only while moving, so focus rings are never clipped at rest.
 * By default nothing animates on first render (a message that is already there is just there);
 * pass `animateOnMount` for a message that should slide in when the page opens.
 */
export function Collapse({ show, children, className, animateOnMount = false }) {
  return (
    <AnimatePresence initial={animateOnMount}>
      {show ? (
        <motion.div
          key="collapse"
          initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
          animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
          exit={{ height: 0, opacity: 0, overflow: 'hidden', transition: { duration: dur.fast, ease: EASE } }}
          transition={{ duration: dur.base, ease: EASE }}
          className={className}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
