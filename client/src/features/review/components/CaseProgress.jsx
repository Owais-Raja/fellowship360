import { cx } from '../../../components/ui/styles.js';

/**
 * Five steps of one case, left to right. Each step is a bar plus a word and a short status, so
 * state never depends on colour alone ("Done", "2 of 5 verified", "Locked").
 */
export function CaseProgress({ steps }) {
  return (
    <ol aria-label="Progress of this case" className={cx('grid gap-x-4 gap-y-3 sm:grid-cols-2', steps.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5')}>
      {steps.map((step) => (
        <li key={step.key} className="space-y-1.5" data-state={step.state}>
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-track">
            <div className={cx('h-full rounded-full bg-primary', step.state === 'locked' && 'opacity-0')} style={{ width: `${Math.round(step.fraction * 100)}%` }} />
          </div>
          <p className={cx('text-sm font-semibold', step.state === 'locked' ? 'text-ink-muted' : 'text-ink')}>{step.label}</p>
          <p className="text-sm text-ink-muted">{step.detail}</p>
        </li>
      ))}
    </ol>
  );
}
