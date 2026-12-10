import { motion } from 'framer-motion';
import { EASE } from '../../lib/motion.js';

// One colour per status, picked to differ in lightness as well as hue. The bar only shows
// proportion; the table beside it always carries the status names and counts.
const COLORS = {
  SUBMITTED: '#1f5a96',
  RESUBMITTED: '#6f9bc9',
  UNDER_REVIEW: '#3b3f8f',
  NEEDS_CORRECTION: '#9a5b00',
  APPROVED: '#2f7d32',
  REJECTED: '#b3261e'
};

/**
 * A stacked bar of how a scheme's applications split by status. Decorative (aria-hidden):
 * the same numbers are in the table underneath. Segments grow from the left, 80 ms apart.
 *
 * @param {{ items: { status: string, count: number }[] }} props
 */
export function StatusMix({ items, className }) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  if (total === 0) return null;
  return (
    <div aria-hidden="true" className={`flex h-3 gap-0.5 overflow-hidden rounded-md bg-surface-muted ${className ?? ''}`}>
      {items.map((item, index) => (
        <motion.i
          key={item.status}
          className="block h-full origin-left"
          style={{ width: `${(item.count / total) * 100}%`, background: COLORS[item.status] ?? '#7c8681' }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.45, delay: index * 0.08, ease: EASE }}
        />
      ))}
    </div>
  );
}
