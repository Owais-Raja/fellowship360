import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Spotlight } from './Spotlight.jsx';
import { TourCard } from './TourCard.jsx';
import { computePlacement } from './placement.js';
import { targetsOf } from './tours/index.js';
import { useIsCompact } from './useIsCompact.js';
import { useTargetRect } from './useTargetRect.js';

/** What a step says when it is wording the same step differently for the target that was found (the Menu button on a phone). */
function bodyFor(step, resolved) {
  const entry = resolved?.element ? targetsOf(step)[resolved.index] : null;
  return entry?.body ?? step.body;
}

/** The spotlight and the card for the step that has been found. Everything about *where* lives here. */
export function TourOverlay({ tour, index, resolved, onBack, onNext, onSkip, onClose, onLost }) {
  const step = tour.steps[index];
  const compact = useIsCompact();
  const targets = useMemo(() => targetsOf(step), [step]);
  const rect = useTargetRect(resolved, targets, onLost);
  const waitingForRect = Boolean(resolved?.element) && !rect;
  const cardRef = useRef(null);
  const [size, setSize] = useState(null);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));

  useLayoutEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); window.visualViewport?.removeEventListener('resize', onResize); };
  }, []);

  // The card's own size decides where it fits; measure it after it renders and whenever its text changes.
  useLayoutEffect(() => {
    const node = cardRef.current;
    if (!node) return undefined;
    const measure = () => setSize((old) => (old && old.width === node.offsetWidth && old.height === node.offsetHeight ? old : { width: node.offsetWidth, height: node.offsetHeight }));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [step.id, compact, waitingForRect]);

  const placement = useMemo(() => {
    if (compact || !size) return null;
    return computePlacement({ target: resolved?.element ? rect : null, size, viewport, preferred: step.placement ?? 'bottom' });
  }, [compact, size, rect, viewport, resolved, step.placement]);

  return createPortal(
    <>
      <Spotlight rect={resolved?.element ? rect : null} />
      {!waitingForRect ? (
        <TourCard
          ref={cardRef} step={step} body={bodyFor(step, resolved)} index={index} total={tour.steps.length}
          placement={placement} compact={compact} onBack={onBack} onNext={onNext} onSkip={onSkip} onClose={onClose}
        />
      ) : null}
    </>,
    document.body
  );
}

/** Between steps (a new page is loading): keep the page dimmed and say so, so the wait never looks like a hang. */
export function TourPending() {
  return createPortal(
    <>
      <Spotlight rect={null} />
      <p role="status" className="fixed bottom-6 left-1/2 z-[61] -translate-x-1/2 rounded-full bg-surface px-4 py-2 text-sm font-medium text-ink shadow-overlay">
        Loading the next step…
      </p>
    </>,
    document.body
  );
}
