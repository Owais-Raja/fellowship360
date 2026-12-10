import { useEffect, useId, useRef } from 'react';
import { MotionGlobalConfig } from 'framer-motion';
import { cx } from './styles.js';

const EXIT_MS = 150;

/** True when the person asked for less motion, or when animations are switched off (tests). */
function skipsMotion() {
  if (MotionGlobalConfig.skipAnimations) return true;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Modal dialog on the native <dialog> element (focus containment, Escape and the
 * backdrop come from the browser). Controlled: the parent owns `open` and closes it
 * in `onClose`, which also runs on Escape. Clicking the backdrop does nothing, so a
 * confirmation is never dismissed by accident.
 *
 * On open, focus moves to the dialog itself rather than to an action, so neither
 * "Confirm" nor "Cancel" is pre-selected. Focus returns to the opener on close.
 *
 * Motion: the backdrop fades in over 150 ms and the panel rises 8 px in 200 ms (CSS in
 * index.css). On close the panel drops 4 px and fades in 120 ms before the dialog closes.
 * No motion under reduced motion.
 *
 * Use for irreversible confirmations (submit, approve, reject) and short forms
 * that must not be lost in a long page (resolve a correction).
 */
export function Dialog({ open, onClose, title, description, children, actions, className }) {
  const ref = useRef(null);
  const opener = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const isOpen = dialog.hasAttribute('open');
    if (open && !isOpen) {
      opener.current = document.activeElement;
      // showModal is missing in some test environments (jsdom); fall back to the attribute.
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      dialog.focus();
      return undefined;
    }
    if (!open && isOpen) {
      const finish = () => {
        // Drop the forwards-filled exit animation so the dialog opens normally next time.
        dialog.getAnimations?.({ subtree: true }).forEach((animation) => animation.cancel());
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
        opener.current?.focus?.();
      };
      if (skipsMotion() || typeof dialog.animate !== 'function') {
        finish();
        return undefined;
      }
      let cancelled = false;
      const options = { duration: EXIT_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'forwards' };
      const panel = dialog.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(4px)' }], options);
      try { dialog.animate([{ opacity: 1 }, { opacity: 0 }], { ...options, pseudoElement: '::backdrop' }); } catch { /* older browsers: the backdrop just closes with the panel */ }
      panel.finished.then(() => { if (!cancelled) finish(); }, () => { if (!cancelled) finish(); });
      return () => { cancelled = true; panel.cancel(); };
    }
    return undefined;
  }, [open]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      className={cx(
        'm-auto w-[min(32.5rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-overlay',
        'backdrop:bg-ink/45 focus-visible:outline-none',
        className
      )}
    >
      <div className="space-y-4 p-6">
        <div className="space-y-2">
          <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
          {description ? <p id={descriptionId} className="text-sm leading-6 text-ink-muted">{description}</p> : null}
        </div>
        {children}
        {actions ? <div className="flex flex-wrap justify-end gap-3 pt-2">{actions}</div> : null}
      </div>
    </dialog>
  );
}
