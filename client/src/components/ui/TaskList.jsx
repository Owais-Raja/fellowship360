import { useId } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { dur, EASE } from '../../lib/motion.js';
import { cx, linkStyles } from './styles.js';

/**
 * GOV.UK-style task list: one row per task, the task name, an optional hint and a
 * status on the right (usually a Tag).
 *
 * A task opens through `to` (router link), `href` (in-page link) or `onSelect`
 * alone (a button: the whole row is clickable, and `current` marks the open task
 * with aria-current="step"). The green bar on the current row slides to the next
 * current row (a shared layout animation, 220 ms).
 *
 * @param {{ items: { key: string, title: React.ReactNode, href?: string, to?: string, onSelect?: () => void, current?: boolean, hint?: React.ReactNode, status?: React.ReactNode }[] }} props
 */
export function TaskList({ items, className }) {
  const barId = useId();
  return (
    <ul className={cx('divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface', className)}>
      {items.map((item) => {
        const body = (title) => (
          <>
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="block text-[0.9375rem]">{title}</span>
              {item.hint ? <span className="block text-sm text-ink-muted">{item.hint}</span> : null}
            </span>
            {item.status ? <span className="shrink-0">{item.status}</span> : null}
          </>
        );
        const row = 'flex items-center justify-between gap-3 px-4 py-3.5';

        if (item.onSelect && !item.href && !item.to) {
          return (
            <li key={item.key}>
              <button
                type="button"
                aria-current={item.current ? 'step' : undefined}
                onClick={item.onSelect}
                className={cx(
                  row,
                  'relative w-full text-left transition-colors hover:bg-surface-muted',
                  item.current ? 'bg-primary-subtle hover:bg-primary-subtle' : ''
                )}
              >
                {item.current ? (
                  <motion.span
                    aria-hidden="true"
                    layoutId={`${barId}-current`}
                    className="absolute inset-y-0 left-0 w-[3px] bg-primary"
                    transition={{ duration: dur.base, ease: EASE }}
                  />
                ) : null}
                {body(<span className="font-semibold text-ink">{item.title}</span>)}
              </button>
            </li>
          );
        }

        let name = <span className="font-medium text-ink">{item.title}</span>;
        if (item.to) name = <Link to={item.to} className={linkStyles}>{item.title}</Link>;
        else if (item.href) name = <a href={item.href} onClick={item.onSelect} className={linkStyles}>{item.title}</a>;
        return <li key={item.key} className={row}>{body(name)}</li>;
      })}
    </ul>
  );
}
