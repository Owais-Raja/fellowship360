// Motion language for the app (see the interface spec, section "Motion language").
// Motion explains a change: short, no bounce, only opacity and transform (plus height
// for disclosures). Reduced motion is handled once, by <MotionConfig reducedMotion="user">
// in App.jsx, which drops transforms and keeps opacity.

/** The app's one easing curve (the same as --ease-standard in index.css). */
export const EASE = [0.2, 0, 0, 1];

/** Durations in seconds. */
export const dur = Object.freeze({ instant: 0.1, fast: 0.15, base: 0.22, slow: 0.32 });

/** Markers on the journey tracker and timeline only. Critically damped: no visible overshoot. */
export const SPRING = Object.freeze({ type: 'spring', stiffness: 380, damping: 32 });

/** Stagger step between siblings, in seconds. Lists beyond 8 items stop staggering (see staggerDelay). */
export const STAGGER_STEP = 0.05;
export const STAGGER_MAX_ITEMS = 8;

/** Delay for the nth item of a list, capped so a long list never takes more than ~400 ms to appear. */
export const staggerDelay = (index, step = STAGGER_STEP) => Math.min(index, STAGGER_MAX_ITEMS) * step;

export const fadeUp = Object.freeze({
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: dur.base, ease: EASE } }
});

export const fade = Object.freeze({
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: dur.base, ease: EASE } }
});

export const pop = Object.freeze({
  hidden: { opacity: 0, scale: 0.6 },
  show: { opacity: 1, scale: 1, transition: SPRING }
});

/** Variants for a list container: children using fadeUp/fade/pop appear one after another. */
export const staggerContainer = (step = STAGGER_STEP, delayChildren = 0) => ({
  hidden: {},
  show: { transition: { staggerChildren: step, delayChildren } }
});

/** Whole days from `from` to `to` (both ISO dates or Date objects), never below zero. null if unreadable. */
export function daysUntil(to, from = new Date()) {
  const end = new Date(to);
  const start = new Date(from);
  if (Number.isNaN(end.getTime()) || Number.isNaN(start.getTime())) return null;
  const day = 24 * 60 * 60 * 1000;
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const b = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Math.max(0, Math.round((b - a) / day));
}
