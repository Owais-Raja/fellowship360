import { motion } from 'framer-motion';
import { dur, EASE } from '../../lib/motion.js';
import { cx } from './styles.js';

/**
 * A thin progress bar (document upload, step rail). `value` is 0 to 1.
 * The fill grows from the left; it carries role="progressbar" with a label for screen readers.
 */
export function ProgressBar({ value, label, className, fillClassName }) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      className={cx('h-2 overflow-hidden rounded-full bg-surface-muted', className)}
    >
      <motion.div
        className={cx('h-full origin-left rounded-full bg-primary', fillClassName)}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: dur.slow + 0.18, ease: EASE }}
      />
    </div>
  );
}
