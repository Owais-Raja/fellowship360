import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { fadeUp, staggerContainer } from '../../lib/motion.js';

// Entrance helpers. Elements animate from an offset TO their natural style, so the
// resting state is always the real state. Reduced motion (MotionConfig in App.jsx)
// drops the transforms and keeps the fade.

const TAGS = {
  div: motion.div, section: motion.section, article: motion.article, aside: motion.aside, header: motion.header,
  ul: motion.ul, ol: motion.ol, li: motion.li, p: motion.p, h1: motion.h1, h2: motion.h2, h3: motion.h3, span: motion.span, dl: motion.dl, nav: motion.nav, form: motion.form
};
const pick = (as) => TAGS[as] ?? motion.div;

/** One element that enters on its own (hero text, a card, a panel). `delay` is in seconds. */
export function Reveal({ as = 'div', variants = fadeUp, delay = 0, ...props }) {
  const Element = pick(as);
  const withDelay = useMemo(() => (delay ? {
    hidden: variants.hidden,
    show: { ...variants.show, transition: { ...variants.show.transition, delay } }
  } : variants), [variants, delay]);
  return <Element variants={withDelay} initial="hidden" animate="show" {...props} />;
}

/** A group whose `StaggerItem` children enter one after another. */
export function Stagger({ as = 'div', step, delay = 0, inView = false, ...props }) {
  const Element = pick(as);
  const variants = useMemo(() => staggerContainer(step, delay), [step, delay]);
  const trigger = inView
    ? { initial: 'hidden', whileInView: 'show', viewport: { once: true, amount: 0.2 } }
    : { initial: 'hidden', animate: 'show' };
  return <Element variants={variants} {...trigger} {...props} />;
}

/** A child of `Stagger` (or of any parent that sets the "hidden" and "show" variant labels). */
export function StaggerItem({ as = 'div', variants = fadeUp, ...props }) {
  const Element = pick(as);
  return <Element variants={variants} {...props} />;
}
