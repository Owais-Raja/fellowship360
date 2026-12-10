import { motion } from 'framer-motion';
import { EASE } from '../../lib/motion.js';

// Illustrations in the spirit of Warli folk art (the line-and-triangle style painted on village
// walls): round heads, two triangles for the body, thin limbs. They are drawn as SVG with
// `currentColor`, so a parent sets the colour. All of it is decoration (aria-hidden) and the
// loops here stop under reduced motion (MotionConfig in App.jsx).

const STROKE = { stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };

const ARMS = {
  down: 'M10 18 L5 38 M30 18 L35 38',
  wave: 'M10 18 L4 3 M30 18 L35 38',
  book: 'M10 18 L9 36 L17 31 M30 18 L31 36 L23 31',
  scroll: 'M10 18 L5 38 M30 18 L36 8'
};

/**
 * One figure. The origin (0, 0) is the middle of the feet, so figures stand on a line or point
 * outwards from a ring. `scale` 1 is about 76 units tall.
 */
export function Person({ x = 0, y = 0, scale = 1, rotate = 0, pose = 'down', cap = false, bob = false, delay = 0 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      <g transform="translate(-20 -76)">
      <motion.g
        animate={bob ? { y: [0, -2.5, 0] } : undefined}
        transition={bob ? { duration: 2.6, delay, ease: 'easeInOut', repeat: Infinity } : undefined}
      >
        <circle cx="20" cy="7" r="5.5" fill="currentColor" />
        <path d="M9 16 H31 L20 35 Z M20 35 L28 56 H12 Z" fill="currentColor" />
        <path d="M16 56 L13 76 M24 56 L27 76" strokeWidth="2.6" {...STROKE} />
        <path d={ARMS[pose] ?? ARMS.down} strokeWidth="2.4" {...STROKE} />
        {pose === 'book' ? <rect x="13" y="26" width="14" height="9" rx="1" strokeWidth="2" {...STROKE} /> : null}
        {pose === 'scroll' ? <rect x="33.5" y="-4" width="5" height="14" rx="2.5" fill="currentColor" transform="rotate(14 36 3)" /> : null}
        {cap ? <path d="M11 2.5 L20 -2 L29 2.5 L20 7 Z M27 4 V11" strokeWidth="2" {...STROKE} fill="currentColor" /> : null}
      </motion.g>
      </g>
    </g>
  );
}

/** A tree that draws itself when scrolled into view, then sways a little. */
export function Tree({ x = 0, y = 0, scale = 1 }) {
  const draw = (delay) => ({
    initial: { pathLength: 0 },
    whileInView: { pathLength: 1 },
    viewport: { once: true, amount: 0.4 },
    transition: { duration: 1.1, delay, ease: EASE }
  });
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <motion.g animate={{ rotate: [-1.2, 1.2, -1.2] }} transition={{ duration: 6, ease: 'easeInOut', repeat: Infinity }} style={{ originX: '0px', originY: '0px' }}>
        <motion.path d="M0 0 V-62" strokeWidth="2.6" {...STROKE} {...draw(0)} />
        <motion.path d="M0 -20 L-16 -34 M0 -20 L16 -34 M0 -36 L-20 -54 M0 -36 L20 -54 M0 -52 L-12 -70 M0 -52 L12 -70 M0 -62 V-80" strokeWidth="2" {...STROKE} {...draw(0.35)} />
        {[[-16, -34], [16, -34], [-20, -54], [20, -54], [-12, -70], [12, -70], [0, -80]].map(([cx, cy], index) => (
          <motion.circle
            key={`${cx}${cy}`} cx={cx} cy={cy} r="3.4" fill="currentColor"
            initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.9 + index * 0.07, ease: EASE }}
          />
        ))}
      </motion.g>
    </g>
  );
}

/** A hut with a pitched roof, drawn on scroll-in. */
export function Hut({ x = 0, y = 0, scale = 1 }) {
  const draw = (delay) => ({
    initial: { pathLength: 0 },
    whileInView: { pathLength: 1 },
    viewport: { once: true, amount: 0.4 },
    transition: { duration: 0.9, delay, ease: EASE }
  });
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <motion.path d="M0 0 V-34 H46 V0 Z" strokeWidth="2.4" {...STROKE} {...draw(0)} />
      <motion.path d="M-6 -34 L23 -60 L52 -34 Z" strokeWidth="2.4" {...STROKE} {...draw(0.4)} />
      <motion.path d="M18 0 V-20 H28 V0" strokeWidth="2.2" {...STROKE} {...draw(0.8)} />
      <motion.path d="M23 -60 V-76 L36 -71 L23 -66" strokeWidth="2" {...STROKE} {...draw(1.1)} />
    </g>
  );
}

/** The sun: a disc with rays that turns slowly. */
export function Sun({ x = 0, y = 0, scale = 1, duration = 50 }) {
  const rays = Array.from({ length: 12 }, (_, index) => index * 30);
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <motion.g animate={{ rotate: 360 }} transition={{ duration, ease: 'linear', repeat: Infinity }} style={{ originX: '0px', originY: '0px' }}>
        <circle r="9" fill="currentColor" />
        {rays.map((angle) => <path key={angle} d="M0 -14 V-21" strokeWidth="2.2" {...STROKE} transform={`rotate(${angle})`} />)}
      </motion.g>
    </g>
  );
}

/** A small aeroplane that crosses the sky and returns. */
export function Plane({ x = 0, y = 0, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <motion.g animate={{ x: [-14, 18, -14], y: [3, -5, 3] }} transition={{ duration: 9, ease: 'easeInOut', repeat: Infinity }}>
        <path d="M0 0 L26 -3 L34 0 L26 3 Z" fill="currentColor" />
        <path d="M11 -1 L3 -12 L8 -12 L19 -2 M11 1 L3 12 L8 12 L19 2 M0 0 L-3 -6 L1 -6 L5 -1" strokeWidth="1.8" {...STROKE} />
      </motion.g>
    </g>
  );
}

/** A globe: a circle with a meridian and two parallels. */
export function Globe({ x = 0, y = 0, scale = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle r="15" strokeWidth="2" {...STROKE} />
      <motion.ellipse
        rx="6" ry="15" strokeWidth="1.6" {...STROKE}
        animate={{ rx: [6, 1.5, 6] }} transition={{ duration: 7, ease: 'easeInOut', repeat: Infinity }}
      />
      <path d="M-15 0 H15 M-12 -8 H12 M-12 8 H12" strokeWidth="1.4" {...STROKE} />
    </g>
  );
}

/** A ring of figures facing outwards, like the circle dance. The ring turns; the figures turn with it. */
export function DanceRing({ radius = 100, count = 8, figure = 0.4, duration = 90, cx = 0, cy = 0 }) {
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <motion.g animate={{ rotate: 360 }} transition={{ duration, ease: 'linear', repeat: Infinity }} style={{ originX: '0px', originY: '0px' }}>
        {Array.from({ length: count }, (_, index) => {
          const angle = (360 / count) * index;
          const rad = (angle * Math.PI) / 180;
          return (
            <Person
              key={angle}
              x={Math.sin(rad) * radius}
              y={-Math.cos(rad) * radius}
              rotate={angle}
              scale={figure}
              pose={index % 2 ? 'wave' : 'down'}
            />
          );
        })}
      </motion.g>
    </g>
  );
}
