import { useEffect, useRef } from 'react';
import { CircleAlert } from 'lucide-react';
import { cx, linkStyles } from './styles.js';

/**
 * GOV.UK-style error summary at the top of a form: what went wrong, with a link
 * to each field. It takes focus when it appears so keyboard and screen reader
 * users hear it at once. Each field still shows its own message too.
 *
 * @param {{ title?: string, description?: string, errors?: { href?: string, text: string }[] }} props
 */
export function ErrorSummary({ title = 'There is a problem', description, errors = [], className }) {
  const ref = useRef(null);
  const signature = `${description ?? ''}|${errors.map((item) => item.text).join('|')}`;
  useEffect(() => { ref.current?.focus(); }, [signature]);

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className={cx('rounded-lg border-2 border-error bg-surface p-4 text-ink focus-visible:outline-offset-4', className)}
    >
      <p className="flex items-center gap-2 font-semibold">
        <CircleAlert aria-hidden="true" className="size-5 shrink-0 text-error" />
        {title}
      </p>
      {description ? <p className="mt-2 text-sm leading-6">{description}</p> : null}
      {errors.length > 0 ? (
        <ul className="mt-2 space-y-1 text-sm">
          {errors.map((item) => (
            <li key={`${item.href ?? ''}${item.text}`}>
              {item.href ? <a href={item.href} className={cx(linkStyles, 'text-error-ink hover:text-error')}>{item.text}</a> : item.text}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
