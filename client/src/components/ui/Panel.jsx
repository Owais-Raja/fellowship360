import { useId } from 'react';
import { cx } from './styles.js';

/**
 * A white container (the "card"): 1px line border, 12px radius.
 *
 * `variant="flat"` (default) is for forms, tables and evidence: border only.
 * `variant="raised"` is for summary and link cards: a soft shadow, and a 2px lift on hover.
 * Never put a Panel inside another Panel: use spacing or a divider instead.
 *
 * With a `title`, it renders a header (title + optional description and actions)
 * and labels the region by that title.
 */
export function Panel({
  as = 'section',
  variant = 'flat',
  title,
  titleAs = 'h2',
  description,
  actions,
  footer,
  children,
  className,
  bodyClassName,
  ...props
}) {
  const Element = as;
  const Title = titleAs;
  const titleId = useId();
  const hasHeader = Boolean(title || actions);
  return (
    <Element
      aria-labelledby={title ? titleId : undefined}
      {...props}
      className={cx(
        'overflow-hidden rounded-xl border border-line bg-surface',
        variant === 'raised' && 'shadow-raised transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-hover hover:shadow-overlay motion-reduce:hover:translate-y-0',
        className
      )}
    >
      {hasHeader ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 space-y-1">
            {title ? <Title id={titleId} className="text-lg font-semibold text-ink">{title}</Title> : null}
            {description ? <p className="text-sm text-ink-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cx('px-5 py-4', bodyClassName)}>{children}</div>
      {footer ? <footer className="border-t border-line bg-surface-muted px-5 py-3 text-sm text-ink-muted">{footer}</footer> : null}
    </Element>
  );
}
