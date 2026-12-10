import { Check } from 'lucide-react';
import { cx } from './styles.js';

/**
 * A radio button drawn as a card (choose one scheme). A real <input type="radio"> sits inside,
 * so the keyboard, grouping and screen-reader behaviour are the browser's. The chosen card gets
 * a green ring and a check; a disabled card says why in `children`.
 */
export function ChoiceCard({ name, value, checked, onChange, disabled = false, eyebrow, status, title, children, className }) {
  return (
    <label
      className={cx(
        'flex gap-3.5 rounded-xl border-[1.5px] p-[18px] transition-[border-color,box-shadow] duration-150',
        'has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
        disabled ? 'cursor-not-allowed border-line bg-surface-muted text-ink-muted' : 'cursor-pointer bg-surface hover:border-line-strong',
        checked && !disabled ? 'border-primary shadow-[0_0_0_3px_var(--color-primary-subtle)]' : !disabled && 'border-line',
        className
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={cx(
          'mt-0.5 grid size-[22px] shrink-0 place-items-center rounded-full border-2 text-white transition-colors duration-150',
          checked && !disabled ? 'border-primary bg-primary' : 'border-line-strong'
        )}
      >
        {checked && !disabled ? <Check className="size-3.5" /> : null}
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-ink">{eyebrow}</span>
          {status}
        </span>
        <span className="block text-lg font-semibold text-ink">{title}</span>
        <span className="block text-sm text-ink-muted">{children}</span>
      </span>
    </label>
  );
}
