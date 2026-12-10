import { motion } from 'framer-motion';
import { EASE } from '../../lib/motion.js';
import { Hut, Person, Sun, Tree } from './warli.jsx';

/**
 * A short folk-art scene for the sign-in panel: a student walks along the path towards the school
 * hut while the sun turns and the tree sways. Decoration only; the walk and the turning stop
 * under reduced motion.
 */
export function SignInScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 360 170" className="block h-auto w-full text-[#efe9d6]">
      <motion.path
        d="M10 148 H350" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, delay: 0.3, ease: EASE }}
      />
      <Sun x={300} y={36} scale={0.95} />
      <Tree x={44} y={148} scale={1} />
      <Hut x={262} y={148} scale={1.15} />
      <Person x={150} y={148} scale={0.8} pose="wave" bob delay={0.5} />
      <motion.g
        initial={{ x: 70, opacity: 0 }}
        animate={{ x: [70, 70, 200, 200], opacity: [0, 1, 1, 0] }}
        transition={{ duration: 9, times: [0, 0.08, 0.92, 1], ease: 'easeInOut', repeat: Infinity, repeatDelay: 1 }}
      >
        <Person x={0} y={148} scale={1} pose="book" cap bob />
      </motion.g>
    </svg>
  );
}
