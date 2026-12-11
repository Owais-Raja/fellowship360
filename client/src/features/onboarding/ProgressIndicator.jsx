import { cx } from '../../components/ui/styles.js';

/**
 * "Step 3 of 7" plus a segmented bar. The words carry the meaning for everyone; the bar is a picture of them.
 * The current segment is longer, so position reads at a glance and not by colour alone.
 */
export function ProgressIndicator({ index, total }) {
  return (
    <div className="flex items-center gap-3">
      <p className="text-sm font-medium tabular-nums text-ink-muted">Step {index + 1} of {total}</p>
      <div aria-hidden="true" className="flex flex-1 items-center gap-1">
        {Array.from({ length: total }, (_, position) => (
          <span
            key={position}
            className={cx(
              'h-1.5 rounded-full transition-[flex-grow,background-color] duration-200',
              position < index ? 'flex-1 bg-primary' : position === index ? 'flex-[2] bg-primary' : 'flex-1 bg-track'
            )}
          />
        ))}
      </div>
    </div>
  );
}
