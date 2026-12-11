import { cx } from './styles.js';

// Below md, a `stack` table shows each row as a block; cells with a `label` show it above the value.
const STACK = [
  'max-md:[&_thead]:sr-only max-md:[&_tbody]:block max-md:[&_tr]:block max-md:[&_tr]:border-b max-md:[&_tr]:border-line',
  'max-md:[&_tbody_tr:last-child]:border-b-0 max-md:[&_tr]:px-4 max-md:[&_tr]:py-3',
  'max-md:[&_td]:block max-md:[&_td]:border-b-0 max-md:[&_td]:px-0 max-md:[&_td]:py-1 max-md:[&_td]:text-left',
  'max-md:[&_td[data-label]]:before:block max-md:[&_td[data-label]]:before:text-ink-muted max-md:[&_td[data-label]]:before:content-[attr(data-label)]'
].join(' ');

/**
 * Data table with the shared look: header row on surface-muted, ruled rows, no zebra
 * stripes, horizontal scroll on narrow screens (or stacked rows with `stack`). Every
 * table needs a caption; hide it visually with `hideCaption` when a visible heading
 * already names the table.
 */
export function Table({ caption, hideCaption = false, stack = false, children, className }) {
  return (
    // A scroll container must be reachable by keyboard and named, or keyboard users cannot scroll it.
    <div
      role={caption ? 'region' : undefined}
      aria-label={caption || undefined}
      tabIndex={0}
      className={cx('relative overflow-x-auto rounded-xl border border-line bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary', className)}
    >
      <table className={cx('w-full border-collapse text-left text-sm text-ink [&_tbody_tr:last-child>*]:border-b-0', stack && STACK)}>
        {caption ? <caption className={hideCaption ? 'sr-only' : 'px-4 pt-3 pb-2 text-left text-sm font-semibold'}>{caption}</caption> : null}
        {children}
      </table>
    </div>
  );
}

/** Header cell. `scope` defaults to "col"; use scope="row" for a row header inside <tbody>. */
export function Th({ scope = 'col', numeric = false, className, ...props }) {
  return (
    <th
      scope={scope}
      {...props}
      className={cx(
        'border-b border-line px-4 py-2.5 font-medium',
        scope === 'col' ? 'bg-surface-muted text-ink-muted' : 'text-ink',
        numeric && 'text-right',
        className
      )}
    />
  );
}

/** Data cell. `label` names the column for the stacked (mobile) layout of a `stack` table. */
export function Td({ numeric = false, label, className, ...props }) {
  return <td data-label={label} {...props} className={cx('border-b border-line px-4 py-3 align-top', numeric && 'text-right tabular-nums', className)} />;
}
