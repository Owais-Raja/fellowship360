import { Link } from 'react-router-dom';
import { cx } from '../../../components/ui/styles.js';

/**
 * A row of views of one page (the Cases lists, the tabs of a case). Plain links with aria-current,
 * so each view has its own address, Back works, and no tab-panel keyboard model is needed.
 * `items`: [{ key, label, count?, to }].
 */
export function TabNav({ label, items, active }) {
  return (
    <nav aria-label={label} className="border-b border-line">
      <ul className="-mb-px flex flex-wrap gap-x-1">
        {items.map((item) => {
          const current = item.key === active;
          return (
            <li key={item.key}>
              <Link
                to={item.to}
                replace
                aria-current={current ? 'page' : undefined}
                className={cx(
                  'inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors',
                  current ? 'border-primary font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink'
                )}
              >
                {item.label}
                {item.count !== undefined ? (
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-ink">
                    <span className="sr-only">, </span>{item.count}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
