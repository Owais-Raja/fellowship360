import { cx } from '../../../components/ui/styles.js';

/**
 * "What to do now": the one thing the applicant should do next, with its button. `tone="act"` (amber bar) means
 * the officer is waiting on the applicant; `tone="go"` (green bar) means the applicant is simply on their way.
 * `children` is the button or link, so the caller decides whether it navigates or acts.
 */
export function NextActionCard({ eyebrow = 'What to do now', title, text, tone = 'go', children, meta, className }) {
  return (
    <section aria-label={eyebrow} className={cx('flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-xl border bg-surface px-5 py-4', tone === 'act' ? 'accent-bar border-warning-line' : 'accent-bar-go border-line', className)}>
      <div className="min-w-0 max-w-reading space-y-1">
        <p className={cx('text-xs font-semibold uppercase tracking-wide', tone === 'act' ? 'text-warning-ink' : 'text-primary')}>{eyebrow}</p>
        <h2 className="text-xl font-semibold text-ink">{title}</h2>
        {text ? <p className="text-sm text-ink-muted">{text}</p> : null}
        {meta ? <p className="text-sm text-ink-muted">{meta}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 flex-wrap items-center gap-3">{children}</div> : null}
    </section>
  );
}
