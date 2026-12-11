import { Check, CircleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { InfoTip } from '../../../components/ui/InfoTip.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { cx, linkStyles } from '../../../components/ui/styles.js';
import { HELP } from '../help.jsx';

/**
 * "Ready to decide?": every condition the server will check before it accepts an approval, each one
 * either done or saying exactly what is missing, with a link to the tab that fixes it.
 * `hrefFor(tab)` builds the link; omit it to show the list without links.
 */
export function ReadinessList({ readiness, hrefFor, heading = 'Ready to decide?', headingAs = 'h2', plain = false }) {
  const Heading = headingAs;
  const { items, remaining, decided } = readiness;
  return (
    <section aria-labelledby="readiness-title" className={cx(!plain && 'overflow-hidden rounded-xl border border-line bg-surface')}>
      <div className={cx('flex flex-wrap items-center justify-between gap-2', plain ? 'pb-3' : 'border-b border-line px-5 py-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <Heading id="readiness-title" className="text-lg font-semibold text-ink">{heading}</Heading>
          <InfoTip label={heading}>{HELP.readiness}</InfoTip>
        </div>
        {decided ? null : remaining === 0
          ? <Tag tone="success" icon={<Check />}>Ready</Tag>
          : <Tag tone="warning" icon={<CircleAlert />}>{remaining} {remaining === 1 ? 'step' : 'steps'} left</Tag>}
      </div>
      <ul className={cx('divide-y divide-line', !plain && 'px-5')}>
        {items.map((item) => (
          <li key={item.key} className="flex items-start gap-3 py-3">
            {item.done
              ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              : <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-ink">
                {item.label}
                <span className="sr-only">{item.done ? ' (done)' : ' (not done)'}</span>
              </p>
              <p className="text-ink-muted">{item.detail}</p>
            </div>
            {!item.done && hrefFor ? (
              <Link to={hrefFor(item.tab, item.anchor, item.doc)} className={cx(linkStyles, 'shrink-0 text-sm')}>
                Go there<span className="sr-only">: {item.label}</span>
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
