import { motion } from 'framer-motion';
import { Stagger, StaggerItem } from '../../components/motion/index.js';
import { EASE } from '../../lib/motion.js';
import { Globe, Hut, Person, Plane, Sun, Tree } from './warli.jsx';

// Three small illustrated scenes, one per stage of an application. Folk-art style, cream lines on deep green.

const SCENES = [
  {
    key: 'prepare',
    title: 'Prepare at your own pace',
    text: 'Fill in your details and upload your documents. Your draft stays private until you submit.',
    art: (
      <>
        <Sun x={262} y={44} scale={1.05} />
        <Tree x={218} y={168} scale={1.15} />
        <Person x={122} y={168} scale={1.2} pose="book" bob />
        <Person x={64} y={168} scale={0.9} pose="wave" bob delay={0.7} />
      </>
    )
  },
  {
    key: 'apply',
    title: 'Apply with confidence',
    text: 'Check your answers, submit, and see where your application stands at every step.',
    art: (
      <>
        <Sun x={58} y={46} scale={0.9} duration={60} />
        <Hut x={196} y={168} scale={1.35} />
        <Person x={136} y={168} scale={1.2} pose="scroll" cap bob />
        <Person x={94} y={168} scale={0.85} pose="down" bob delay={0.9} />
      </>
    )
  },
  {
    key: 'further',
    title: 'Go further, near or far',
    text: 'A fellowship for research at home, or a scholarship to study abroad.',
    art: (
      <>
        <Plane x={206} y={52} scale={1.25} />
        <Globe x={258} y={118} scale={1.15} />
        <path d="M70 168 C120 150 170 140 236 120" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2 7" strokeLinecap="round" fill="none" />
        <Person x={84} y={168} scale={1.2} pose="wave" cap bob />
        <Person x={152} y={168} scale={0.85} pose="book" bob delay={0.8} />
      </>
    )
  }
];

function Scene({ art }) {
  return (
    <div className="relative overflow-hidden rounded-t-2xl bg-deep text-[#efe9d6]">
      <svg aria-hidden="true" viewBox="0 0 320 200" className="block h-auto w-full">
        <motion.path
          d="M16 168 H304" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55"
          initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.2, ease: EASE }}
        />
        {art}
      </svg>
    </div>
  );
}

/** "Made for students like you": the three stages as illustrated cards. */
export function Scenes() {
  return (
    <Stagger as="ul" step={0.14} inView className="grid gap-6 md:grid-cols-3">
      {SCENES.map((scene) => (
        <StaggerItem
          as="li"
          key={scene.key}
          className="group overflow-hidden rounded-2xl border border-line bg-page transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-overlay motion-reduce:hover:translate-y-0"
        >
          <Scene art={scene.art} />
          <div className="space-y-2 p-6">
            <h3 className="font-display text-[1.45rem] font-medium leading-snug tracking-[-0.01em] text-deep">{scene.title}</h3>
            <p className="text-[0.95rem] leading-7 text-ink-muted">{scene.text}</p>
          </div>
        </StaggerItem>
      ))}
    </Stagger>
  );
}
