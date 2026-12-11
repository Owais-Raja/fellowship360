import { Info } from 'lucide-react';
import { useId, useState } from 'react';
import { cx } from './styles.js';

/**
 * An "i" button that opens a short explanation right below it (not on hover, so it works on touch and
 * with a keyboard). Place it inside a flex-wrap row next to a heading or label: it renders the button
 * and, when open, a full-width note that wraps onto the next line.
 * `label` names what is explained, for screen readers ("About: Detail").
 */
export function InfoTip({ label, children, className }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`About: ${label}`}
        onClick={() => setOpen((value) => !value)}
        className={cx(
          'inline-grid size-6 shrink-0 place-items-center rounded-full border text-primary transition-colors hover:bg-primary-subtle',
          open ? 'border-primary bg-primary-subtle' : 'border-line-strong bg-surface',
          className
        )}
      >
        <Info aria-hidden="true" className="size-4" />
      </button>
      {open ? (
        <div id={id} role="note" className="basis-full space-y-2 rounded-lg border border-info-line bg-info-subtle px-3 py-2.5 text-sm font-normal text-ink">
          {children}
        </div>
      ) : null}
    </>
  );
}
