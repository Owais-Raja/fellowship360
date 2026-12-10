import { cx } from './styles.js';

/**
 * Key–value list ("check your answers", account details, case facts).
 * Terms in a fixed column on wide screens, stacked on narrow ones; optional
 * per-row action (e.g. a "Change" link).
 *
 * @param {{ items: { key?: string, term: React.ReactNode, value: React.ReactNode, action?: React.ReactNode }[], dense?: boolean }} props
 */
export function SummaryList({ items, dense = false, className }) {
  return (
    <dl className={cx('divide-y divide-line border-t border-line', className)}>
      {items.map((item) => (
        <div
          key={item.key ?? String(item.term)}
          className={cx('grid gap-0.5 sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:gap-4', 'py-2.5')}
        >
          <dt className="text-sm text-ink-muted">{item.term}</dt>
          <dd className={cx('min-w-0 break-words text-ink', dense ? 'text-sm' : 'font-medium')}>{item.value}</dd>
          {item.action ? <dd className="text-sm sm:text-right">{item.action}</dd> : <dd className="hidden sm:block" />}
        </div>
      ))}
    </dl>
  );
}
