import { useCallback, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, CircleHelp, Compass, RotateCcw } from 'lucide-react';
import { cx } from '../../components/ui/styles.js';
import { useDismiss } from '../../components/useDismiss.js';
import { EASE, dur } from '../../lib/motion.js';
import { useTours } from './TourContext.js';

/** What to offer for one tour, given how far the person got. */
function entriesFor(tour, record) {
  const total = tour.steps.length;
  const resumable = record && record.tourVersion === tour.version && record.status !== 'completed' && record.currentStep > 0;
  if (resumable) {
    return [
      { key: `${tour.id}-resume`, label: `Continue ${tour.title.toLowerCase()}`, hint: `Step ${record.currentStep + 1} of ${total}`, action: 'start', icon: Compass },
      { key: `${tour.id}-restart`, label: 'Start it again from the beginning', action: 'restart', icon: RotateCcw }
    ];
  }
  return [{ key: tour.id, label: `Take the ${tour.title.toLowerCase()}`, hint: tour.description, action: record ? 'restart' : 'start', icon: Compass }];
}

const itemClass = 'flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm text-ink hover:bg-surface-muted [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-muted';

/** The tour entries: used inside the Help menu on wide screens and inline in the phone menu. */
export function TourMenuItems({ onDone, className = itemClass }) {
  const { tours, start, restart, statusOf } = useTours();
  return tours.flatMap((tour) => entriesFor(tour, statusOf(tour.id)).map((entry) => {
    const Icon = entry.icon;
    return (
      <li key={entry.key}>
        <button type="button" className={className} onClick={() => { onDone?.(); (entry.action === 'restart' ? restart : start)(tour.id); }}>
          <Icon aria-hidden="true" />
          <span><span className="block">{entry.label}</span>{entry.hint ? <span className="block text-ink-muted">{entry.hint}</span> : null}</span>
        </button>
      </li>
    );
  }));
}

/** "Help" in the top bar: the always-there way back into the tours. Wide screens only; phones use the Menu. */
export function HelpMenu() {
  const { enabled } = useTours();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss({ open, onClose: close, containerRef, triggerRef });
  if (!enabled) return null;
  return (
    <div ref={containerRef} className="relative hidden lg:block" data-tour="help-menu">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
      >
        <CircleHelp aria-hidden="true" className="size-4" />Help
        <ChevronDown aria-hidden="true" className={cx('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <motion.div
          id={panelId}
          initial={{ opacity: 0, scale: 0.98, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: dur.fast, ease: EASE }}
          style={{ transformOrigin: 'top right' }}
          className="absolute right-0 z-20 mt-2 w-80 overflow-hidden rounded-xl border border-line bg-surface py-2 shadow-overlay"
        >
          <p className="px-4 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Guided tours</p>
          <ul><TourMenuItems onDone={close} /></ul>
        </motion.div>
      ) : null}
    </div>
  );
}

