// Class recipes for the shared UI components. Kept in a plain module so they can
// also be applied to elements the components do not render themselves, such as a
// React Router <Link> that should look like a button.

/** Joins class names, skipping falsy values. */
export function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

// Press feedback: scale to 0.98 for 100 ms (not under reduced motion). Hover on primary adds a soft green shadow.
const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium '
  + 'transition-[color,background-color,border-color,box-shadow,transform] duration-150 '
  + 'active:scale-[0.98] motion-reduce:active:scale-100 '
  + 'disabled:cursor-not-allowed disabled:shadow-none disabled:active:scale-100 [&_svg]:size-4 [&_svg]:shrink-0';

// `disabled:` is emitted after `hover:` by Tailwind, so a disabled button never shows a hover colour.
const BUTTON_VARIANTS = {
  primary: 'bg-primary text-white hover:bg-primary-hover hover:shadow-primary disabled:bg-surface-muted disabled:text-ink-disabled',
  secondary: 'border border-line-strong bg-secondary text-ink hover:bg-secondary-hover disabled:border-line disabled:bg-secondary disabled:text-ink-disabled',
  danger: 'bg-error text-white hover:bg-error-hover disabled:bg-surface-muted disabled:text-ink-disabled',
  // Looks like a link, behaves like a button. No padding so it sits inline with text.
  tertiary: 'text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover hover:decoration-2 disabled:text-ink-disabled disabled:no-underline'
};

const BUTTON_SIZES = {
  sm: 'min-h-8 px-3 py-1 text-sm',      // dense officer tables and toolbars
  md: 'min-h-10 px-4 py-2 text-sm',     // default
  lg: 'min-h-11 px-5 py-2.5 text-base'  // applicant primary actions (44px target)
};

/**
 * @param {{ variant?: 'primary'|'secondary'|'danger'|'tertiary', size?: 'sm'|'md'|'lg', fullWidth?: boolean, className?: string }} [options]
 */
export function buttonStyles({ variant = 'primary', size = 'md', fullWidth = false, className } = {}) {
  return cx(
    BUTTON_BASE,
    BUTTON_VARIANTS[variant] ?? BUTTON_VARIANTS.primary,
    variant === 'tertiary' ? (size === 'lg' ? 'text-base' : 'text-sm') : (BUTTON_SIZES[size] ?? BUTTON_SIZES.md),
    fullWidth && 'w-full',
    className
  );
}

/** Inline text link (body copy, "Go to …", "View requirements"). */
export const linkStyles =
  'font-medium text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover hover:decoration-2';

/** Shared look of text inputs, selects and textareas. */
export const controlStyles =
  'block w-full min-h-11 rounded-lg border border-line-strong bg-surface px-3 py-2 text-base text-ink '
  + 'placeholder:text-ink-muted transition-[color,background-color,border-color,box-shadow] duration-150 '
  + 'hover:shadow-[0_0_0_3px_var(--color-primary-subtle)] disabled:hover:shadow-none '
  + 'disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-muted disabled:text-ink-disabled '
  + 'aria-[invalid=true]:border-error aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-error';

/** Status colours. One vocabulary for every tag, alert and highlighted panel. */
export const TONE_STYLES = {
  neutral: { tag: 'bg-neutral-subtle text-neutral-ink ring-neutral-line', icon: 'text-neutral-ink', box: 'border-neutral-line bg-neutral-subtle' },
  info: { tag: 'bg-info-subtle text-info-ink ring-info-line', icon: 'text-info', box: 'border-info-line bg-info-subtle' },
  success: { tag: 'bg-success-subtle text-success-ink ring-success-line', icon: 'text-success', box: 'border-success-line bg-success-subtle' },
  warning: { tag: 'bg-warning-subtle text-warning-ink ring-warning-line', icon: 'text-warning', box: 'border-warning-line bg-warning-subtle' },
  error: { tag: 'bg-error-subtle text-error-ink ring-error-line', icon: 'text-error', box: 'border-error-line bg-error-subtle' }
};

export const toneStyles = (tone) => TONE_STYLES[tone] ?? TONE_STYLES.neutral;
