import { useEffect, useRef } from 'react';
import { MotionGlobalConfig, animate, useReducedMotion } from 'framer-motion';
import { dur, EASE } from '../../lib/motion.js';

/**
 * A number that counts up when it first appears. The real number is in the DOM from the
 * first paint (tests, screen readers and "reduce motion" all see the final value); the count
 * only rewrites the visible text while it runs.
 */
export function CountUp({ to, duration = 0.7, className, ...props }) {
  const ref = useRef(null);
  const from = useRef(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    const node = ref.current;
    const target = Number(to);
    if (!node || reduce || MotionGlobalConfig.skipAnimations || !Number.isFinite(target)) {
      from.current = Number.isFinite(target) ? target : 0;
      return undefined;
    }
    const controls = animate(from.current, target, {
      duration: Math.max(dur.fast, duration),
      ease: EASE,
      onUpdate: (value) => { node.textContent = String(Math.round(value)); }
    });
    from.current = target;
    return () => {
      controls.stop();
      node.textContent = String(target);
    };
  }, [to, duration, reduce]);

  return <span ref={ref} className={className} {...props}>{to}</span>;
}
