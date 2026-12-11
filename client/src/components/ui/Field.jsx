import { useId, useMemo } from 'react';
import { ChevronDown, CircleAlert, Lock } from 'lucide-react';
import { RingOnce } from '../motion/RingOnce.jsx';
import { InfoTip } from './InfoTip.jsx';
import { Tag } from './Tag.jsx';
import { FieldContext, useFieldContext } from './fieldContext.js';
import { controlStyles, cx } from './styles.js';

/**
 * Label, optional hint and error message around one form control.
 * The control inside (Input, Select, Textarea) picks up the id, aria-describedby
 * and aria-invalid automatically. Order follows GOV.UK: label, hint, error, control.
 *
 * Mark optional fields with `optional` instead of marking required ones.
 * `help` adds an "i" button beside the label that opens that explanation (what the field is for and what to enter).
 * `locked` adds a lock icon inside the control (it cannot be changed). `flagged` marks the
 * field an officer asked about: an amber tag beside the label and an amber ring that plays once.
 */
export function Field({ id, label, help, hint, hintHidden = false, error, optional = false, locked = false, flagged = false, flaggedLabel = 'Officer asked about this', children, className }) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const context = useMemo(() => ({
    id: controlId,
    describedBy: [hintId, errorId].filter(Boolean).join(' ') || undefined,
    invalid: Boolean(error)
  }), [controlId, hintId, errorId, error]);

  return (
    <FieldContext.Provider value={context}>
      <div className={cx('space-y-1.5', className)}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <label htmlFor={controlId} className="block text-sm font-medium text-ink">
            {label}
            {optional ? <span className="font-normal text-ink-muted"> (optional)</span> : null}
          </label>
          {flagged ? <Tag tone="warning">{flaggedLabel}</Tag> : null}
          {help ? <InfoTip label={typeof label === 'string' ? label : 'this field'}>{help}</InfoTip> : null}
        </div>
        {hint ? <p id={hintId} className={hintHidden ? 'sr-only' : 'text-sm text-ink-muted'}>{hint}</p> : null}
        {error ? (
          <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-error-ink">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}
        {locked || flagged ? (
          <div className={cx('relative', flagged && '[&_input]:border-warning [&_input]:shadow-[0_0_0_3px_var(--color-warning-subtle)] [&_select]:border-warning [&_select]:shadow-[0_0_0_3px_var(--color-warning-subtle)]')}>
            {children}
            {locked ? (
              <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted">
                <Lock className="size-4" />
              </span>
            ) : null}
            {flagged ? <RingOnce radius="rounded-lg" /> : null}
          </div>
        ) : children}
      </div>
    </FieldContext.Provider>
  );
}

/** Merges the control's own props with what the surrounding <Field> provides. */
function useControlProps({ id, invalid, describedBy }) {
  const field = useFieldContext();
  const isInvalid = invalid ?? field?.invalid ?? false;
  return {
    id: id ?? field?.id,
    'aria-invalid': isInvalid ? 'true' : undefined,
    'aria-describedby': [describedBy, field?.describedBy].filter(Boolean).join(' ') || undefined
  };
}

// A unit (₹, %) sits inside the control's border, in muted text, like the design reference.
const adornment = 'pointer-events-none absolute top-1/2 -translate-y-1/2 text-base text-ink-muted';

/**
 * Text input. `prefix` / `suffix` show a visual unit (₹, %); they are hidden from
 * screen readers, so the label must also name the unit.
 */
export function Input({ id, invalid, prefix, suffix, className, 'aria-describedby': describedBy, ...props }) {
  const control = useControlProps({ id, invalid, describedBy });
  const input = (
    <input
      {...props}
      {...control}
      className={cx(controlStyles, prefix && 'pl-9', suffix && 'pr-9', className)}
    />
  );
  if (!prefix && !suffix) return input;
  return (
    <div className="relative">
      {prefix ? <span aria-hidden="true" className={cx(adornment, 'left-3')}>{prefix}</span> : null}
      {input}
      {suffix ? <span aria-hidden="true" className={cx(adornment, 'right-3')}>{suffix}</span> : null}
    </div>
  );
}

export function Select({ id, invalid, className, children, 'aria-describedby': describedBy, ...props }) {
  const control = useControlProps({ id, invalid, describedBy });
  return (
    <div className="relative">
      <select {...props} {...control} className={cx(controlStyles, 'appearance-none pr-10', className)}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
    </div>
  );
}

export function Textarea({ id, invalid, className, rows = 3, 'aria-describedby': describedBy, ...props }) {
  const control = useControlProps({ id, invalid, describedBy });
  return <textarea rows={rows} {...props} {...control} className={cx(controlStyles, 'min-h-0 resize-y', className)} />;
}
