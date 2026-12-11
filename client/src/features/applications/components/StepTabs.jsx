import { Link } from 'react-router-dom';
import { cx } from '../../../components/ui/styles.js';

/**
 * The steps of preparing an application, as links with their own addresses (?step=documents), so Refresh,
 * Back and a shared link keep the place. `notes` is a short line under each ("4 of 6 uploaded").
 * `active` can be null (nothing open yet).
 */
export function StepTabs({ steps, active, notes, hrefFor, label = 'Steps to prepare your application' }) {
  return (
    <nav aria-label={label}>
      <ol className={cx('grid gap-3', steps.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3')}>
        {steps.map((step, index) => {
          const current = step.id === active;
          return (
            <li key={step.id}>
              <Link
                to={hrefFor(step.id)}
                replace
                aria-current={current ? 'step' : undefined}
                className={cx(
                  'flex min-h-14 flex-col justify-center gap-0.5 rounded-[10px] border bg-surface px-4 py-2.5 transition-[border-color,box-shadow] duration-150 hover:border-line-strong',
                  current ? 'border-primary shadow-[0_0_0_3px_var(--color-primary-subtle)]' : 'border-line'
                )}
              >
                <span className="text-base font-semibold text-ink">{index + 1}. {step.label}</span>
                {notes?.[step.id] ? <span className="text-sm text-ink-muted">{notes[step.id]}</span> : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
