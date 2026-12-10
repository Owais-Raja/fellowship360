import { motion } from 'framer-motion';
import { Check, CircleAlert, X } from 'lucide-react';
import { dur, EASE, SPRING } from '../../lib/motion.js';
import { cx } from './styles.js';

const RING_FROM = '0 0 0 0 rgb(154 91 0 / 0.45)';
const RING_TO = '0 0 0 10px rgb(154 91 0 / 0)';

/**
 * A short, ordered journey (e.g. Prepare → Submitted → Under review → Outcome).
 * The current step is marked with aria-current="step"; an `action` turns the
 * current step into "your action is needed" (warning tone) without adding a step.
 *
 * Motion: completed segments draw left to right (250 ms each, 120 ms apart) and the markers
 * pop in with a critically damped spring. An action marker rings once. Nothing loops.
 *
 * @param {{ steps: { id: string, label: string }[], current: number, action?: string, outcome?: 'success' | 'error', note?: string, label?: string }} props
 */
export function JourneyTracker({ steps, current, action, outcome, note, label = 'Application progress', className }) {
  return (
    <nav aria-label={label} className={className}>
      <ol className="grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:gap-0">
        {steps.map((step, index) => {
          const done = index < current || (index === current && outcome === 'success');
          const isCurrent = index === current;
          const warn = isCurrent && action;
          const failed = isCurrent && outcome === 'error';
          const marker = cx(
            'relative z-[1] flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold',
            done && 'border-primary bg-primary text-white',
            !done && isCurrent && !warn && !failed && 'border-primary bg-surface text-primary',
            warn && 'border-warning bg-warning-subtle text-warning-ink',
            failed && 'border-error bg-error-subtle text-error-ink',
            !done && !isCurrent && 'border-line-strong bg-surface text-ink-muted'
          );
          const delay = index * 0.12;
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className="relative flex min-w-0 items-start gap-2 sm:flex-1 sm:flex-col sm:gap-2 sm:pr-4"
            >
              {index < steps.length - 1 ? (
                <span aria-hidden="true" className="absolute top-3.5 left-9 right-2 hidden h-0.5 overflow-hidden rounded-full bg-line sm:block">
                  <motion.i
                    className="block h-full origin-left bg-primary"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: index < current ? 1 : 0 }}
                    transition={{ duration: 0.25, delay, ease: EASE }}
                  />
                </span>
              ) : null}
              <motion.span
                className={marker}
                aria-hidden="true"
                initial={{ scale: 0.6, opacity: 0 }}
                animate={warn ? { scale: 1, opacity: 1, boxShadow: [RING_FROM, RING_FROM, RING_TO] } : { scale: 1, opacity: 1 }}
                transition={{
                  ...SPRING,
                  delay: delay * 0.5,
                  opacity: { duration: dur.fast, delay: delay * 0.5 },
                  boxShadow: { duration: 1.3, times: [0, 0.35, 1], ease: EASE, delay: delay * 0.5 }
                }}
              >
                {failed ? <X className="size-4" /> : warn ? <CircleAlert className="size-4" /> : done ? <Check className="size-4" /> : index + 1}
              </motion.span>
              <span className="min-w-0 text-base">
                <span className={cx('text-sm', isCurrent ? 'font-semibold text-ink' : 'text-ink-muted')}>
                  {step.label}
                  <span className="sr-only">{done && !isCurrent ? ' (done)' : isCurrent ? ' (current step)' : ' (not started)'}</span>
                </span>
                {isCurrent && (note || action) ? (
                  <span className={cx('block text-sm', warn ? 'font-medium text-warning-ink' : 'text-ink-muted')}>{note || action}</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
