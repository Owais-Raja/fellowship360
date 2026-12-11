import { CountUp } from '../motion/CountUp.jsx';
import { RingOnce } from '../motion/RingOnce.jsx';
import { cx } from './styles.js';

/**
 * A summary figure: a label and a number that counts up once.
 * `flagged` means the reader has to do something: the tile turns amber (with a 4px bar),
 * the label says so in amber, and the tile rings once. A flagged tile always keeps its
 * label and number, so colour is never the only signal.
 *
 * Render inside a <dl>: the label is the <dt>, the number the <dd>. Optional `description` and `action`
 * (a link or button saying what to do about the number) follow as further <dd>s.
 *
 * @param {{ label: React.ReactNode, value: number, flagged?: boolean, note?: React.ReactNode, description?: React.ReactNode, action?: React.ReactNode, icon?: React.ReactNode, testId?: string }} props
 */
export function StatTile({ label, value, flagged = false, note, description, action, icon, testId, className }) {
  return (
    <div
      data-needs-action={flagged || undefined}
      className={cx(
        'relative flex flex-col gap-1.5 rounded-xl border p-4',
        flagged ? 'accent-bar border-warning-line bg-warning-subtle' : 'border-line bg-surface shadow-raised',
        className
      )}
    >
      <dt className={cx('flex items-center gap-1.5 text-sm [&_svg]:size-4', flagged ? 'font-medium text-warning-ink' : 'text-ink-muted')}>
        {icon ? <span aria-hidden="true" className="inline-flex">{icon}</span> : null}
        <span>
          {label}
          {note ? <span className="block font-normal text-ink-muted">{note}</span> : null}
        </span>
      </dt>
      <dd className="text-[2rem] font-semibold leading-[1.1] text-ink tabular-nums" data-testid={testId}>
        <CountUp to={value} />
      </dd>
      {description ? <dd className="text-sm text-ink-muted">{description}</dd> : null}
      {action ? <dd className="mt-auto pt-2">{action}</dd> : null}
      {flagged ? <RingOnce /> : null}
    </div>
  );
}
