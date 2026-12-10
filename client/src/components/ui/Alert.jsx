import { motion } from 'framer-motion';
import { Check, CircleAlert, Info } from 'lucide-react';
import { dur, EASE } from '../../lib/motion.js';
import { cx, toneStyles } from './styles.js';

const ICONS = { info: Info, neutral: Info, success: Check, warning: CircleAlert, error: CircleAlert };

/**
 * A message box: icon + optional title + body + optional actions.
 * Text stays ink-coloured for readability; the tone shows in the icon, border and tint.
 * It fades in over 150 ms when it appears (not under reduced motion transforms; see MotionConfig).
 *
 * `role` defaults to "alert" for errors and to none otherwise. Pass role="status"
 * for a success or progress message that should be announced politely.
 */
export function Alert({ tone = 'info', title, compact = false, children, actions, role, className, ...props }) {
  const Icon = ICONS[tone] ?? Info;
  const styles = toneStyles(tone);
  const resolvedRole = role === undefined ? (tone === 'error' ? 'alert' : undefined) : role;
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: dur.fast, ease: EASE }}
      {...props}
      role={resolvedRole}
      className={cx('flex gap-3 rounded-[10px] border px-4 py-3.5 text-ink', styles.box, className)}
    >
      <Icon aria-hidden="true" className={cx('mt-[3px] size-4 shrink-0', styles.icon)} />
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        {title ? <p className={compact ? 'text-sm font-bold' : 'text-base font-semibold'}>{title}</p> : null}
        {children}
        {actions ? <div className="flex flex-wrap gap-3 pt-2">{actions}</div> : null}
      </div>
    </motion.div>
  );
}
