import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { cx } from '../../components/ui/styles.js';
import { EASE, dur } from '../../lib/motion.js';
import { ProgressIndicator } from './ProgressIndicator.jsx';

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * One step of the tour: where you are, what this is, and the controls.
 * Desktop and tablet: a card beside the target (`placement` says where, with an arrow to the target).
 * Phone: a bottom sheet with safe-area padding, so it never hides under a home indicator.
 * It is a dialog for assistive technology: focus moves to it when the step opens, Tab stays inside it,
 * Escape closes the tour, and the arrow keys move between steps.
 */
export const TourCard = forwardRef(function TourCard({ step, body, index, total, placement, compact, onBack, onNext, onSkip, onClose }, ref) {
  const root = useRef(null);
  const placed = useRef(false);
  const titleId = useId();
  const bodyId = useId();
  const reduce = useReducedMotion();
  const last = index === total - 1;
  useImperativeHandle(ref, () => root.current);
  // The first position is taken without travelling from the corner; later steps glide.
  useEffect(() => { if (placement) placed.current = true; }, [placement]);

  // A new step announces itself: focus the card (its title and text are read), without scrolling the page.
  useEffect(() => { root.current?.focus({ preventScroll: true }); }, [step.id]);

  function onKeyDown(event) {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); return; }
    if (event.key === 'Tab') {
      const items = [...root.current.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { event.preventDefault(); lastItem.focus(); }
      else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); first.focus(); }
    }
    // Arrow keys only when the card itself has focus, so they never fight a focused button.
    if (event.target === root.current) {
      if (event.key === 'ArrowRight') { event.preventDefault(); onNext(); }
      if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); onBack(); }
    }
  }

  const content = (
    <div key={step.id} className="space-y-3 tour-content-in">
      <div className="space-y-1.5">
        <h2 id={titleId} className="text-lg font-semibold leading-snug text-ink">{step.title}</h2>
        <p id={bodyId} className="text-[0.9375rem] leading-6 text-ink-muted">{body}</p>
      </div>
    </div>
  );

  const motionProps = compact
    ? { initial: reduce ? false : { y: '100%' }, animate: { y: 0 }, transition: { duration: dur.base, ease: EASE } }
    : {
      initial: false,
      animate: { x: placement?.left ?? 0, y: placement?.top ?? 0, opacity: placement ? 1 : 0 },
      transition: reduce || !placed.current ? { duration: 0 } : { duration: dur.base, ease: EASE }
    };

  return (
    <motion.div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      data-testid="tour-card"
      style={compact ? undefined : { position: 'fixed', top: 0, left: 0, width: 'min(22.5rem, calc(100vw - 1.5rem))' }}
      className={cx(
        'z-[61] border border-line bg-surface text-ink shadow-overlay focus-visible:outline-none',
        compact
          ? 'fixed inset-x-0 bottom-0 rounded-t-2xl px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]'
          : 'rounded-xl p-5'
      )}
      {...motionProps}
    >
      {!compact && placement?.arrowOffset != null ? <Arrow side={placement.side} offset={placement.arrowOffset} /> : null}
      {compact ? <span aria-hidden="true" className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line-strong/40" /> : null}
      <div className="mb-3 flex items-center gap-2">
        <div className="min-w-0 flex-1"><ProgressIndicator index={index} total={total} /></div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tour"
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink sm:size-9"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {content}
      <div className="mt-4 flex items-center gap-2">
        <Button variant="tertiary" onClick={onSkip} className="mr-auto min-h-11 sm:min-h-9">Skip tour</Button>
        {index > 0 ? <Button variant="secondary" size={compact ? 'lg' : 'md'} onClick={onBack}>Back</Button> : null}
        <Button size={compact ? 'lg' : 'md'} onClick={onNext}>{last ? 'Finish' : 'Next'}</Button>
      </div>
    </motion.div>
  );
});

/** A small square turned 45°, half hidden behind the card's edge, pointing at the target. */
function Arrow({ side, offset }) {
  const base = 'absolute size-3 rotate-45 border bg-surface';
  if (side === 'bottom') return <span aria-hidden="true" style={{ left: offset - 6 }} className={cx(base, '-top-1.5 border-b-0 border-r-0 border-line')} />;
  if (side === 'top') return <span aria-hidden="true" style={{ left: offset - 6 }} className={cx(base, '-bottom-1.5 border-l-0 border-t-0 border-line')} />;
  if (side === 'right') return <span aria-hidden="true" style={{ top: offset - 6 }} className={cx(base, '-left-1.5 border-r-0 border-t-0 border-line')} />;
  return <span aria-hidden="true" style={{ top: offset - 6 }} className={cx(base, '-right-1.5 border-b-0 border-l-0 border-line')} />;
}
