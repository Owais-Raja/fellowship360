import { cx, toneStyles } from './styles.js';

/**
 * Small status label: always text, optionally with an icon, never colour alone.
 * Tones: neutral, info, success, warning (action needed from the reader), error.
 * Square-ish corners (4px) so a tag is never mistaken for a button.
 */
export function Tag({ tone = 'neutral', icon, children, className, ...props }) {
  return (
    <span
      {...props}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-0.5 text-sm font-medium leading-5 ring-1 ring-inset [&_svg]:size-4',
        toneStyles(tone).tag,
        className
      )}
    >
      {icon ? <span aria-hidden="true" className="inline-flex">{icon}</span> : null}
      {children}
    </span>
  );
}
