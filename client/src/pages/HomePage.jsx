import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight, ArrowUpRight, Asterisk, Check, FileText, Sparkle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Sun } from './landing/warli.jsx';
import { Reveal, Stagger, StaggerItem } from '../components/motion/index.js';
import { EASE } from '../lib/motion.js';
import { LogoMark } from '../components/Logo.jsx';
import { DanceRing } from './landing/warli.jsx';
import { Scenes } from './landing/Scenes.jsx';

// Public landing page: a quiet, editorial first screen, then the two schemes, the four steps and
// what to keep ready. Scheme rules, dates and document lists come from the API and are shown after
// sign-in; this page only gives an overview. It has its own slim header and footer.

const SCHEMES = [
  {
    code: 'NFST',
    name: 'National Fellowship for Scheduled Tribes',
    summary: 'For Scheduled Tribe students with a postgraduate qualification who are admitted to full-time M.Phil. or Ph.D. research.',
    programme: 'M.Phil. or Ph.D.'
  },
  {
    code: 'NOS',
    name: 'National Overseas Scholarship for Scheduled Tribes',
    summary: "For Scheduled Tribe students admitted to a Master's or Ph.D. programme at an institution abroad.",
    programme: "Master's or Ph.D."
  }
];

const DOCUMENTS = [
  'A recent photograph',
  'Date of birth evidence',
  'Scheduled Tribe or PVTG certificate',
  'Marksheet of your qualifying examination',
  'Admission letter from your institution',
  'Family income certificate (NOS)'
];

const STEPS = [
  ['Prepare', 'Create an account, fill in your details and upload your documents. Your draft is private until you submit.'],
  ['Submit', 'Check your answers and submit. You can see the status of your application at any time.'],
  ['Under review', 'An officer checks your details and documents. If something needs fixing, you correct only that item.'],
  ['Outcome', 'You see whether your application was approved after review. Approval is a review result, not a scholarship award.']
];

const eyebrow = 'text-[0.72rem] font-semibold uppercase tracking-[0.18em]';
const display = 'font-display tracking-[-0.02em]';

/** A headline line that rises out of a mask. `delay` is in seconds. */
function Line({ children, delay, className }) {
  return (
    <span className="block overflow-hidden pb-[0.12em]">
      <motion.span
        className={`block ${className ?? ''}`}
        initial={{ y: '105%' }}
        animate={{ y: 0 }}
        transition={{ duration: 0.8, delay, ease: [0.2, 0.7, 0.2, 1] }}
      >
        {children}
      </motion.span>
    </span>
  );
}

const floatTo = (distance, duration, delay = 0) => ({
  animate: { y: [0, -distance, 0] },
  transition: { duration, delay, ease: 'easeInOut', repeat: Infinity }
});

/**
 * The hero picture: a tilted "journey" card with two floating notes. Decoration only
 * (aria-hidden, no links, no real data). The cards settle in, then drift slowly; the drift
 * and the slow turn of the sparkles stop under reduced motion.
 */
function HeroArt() {
  const { scrollY } = useScroll();
  const lift = useTransform(scrollY, [0, 600], [0, -36]);
  const rows = [
    ['01', 'Your application', 'Every detail, together', true],
    ['02', 'Your evidence', 'Connected to the source', true],
    ['03', 'Your next step', 'Clarity at every stage', false]
  ];
  return (
    <div aria-hidden="true" className="relative mx-auto h-[430px] w-full max-w-[540px] select-none sm:h-[480px] lg:h-[500px]">
      <p className={`${eyebrow} absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap text-[0.6rem] tracking-[0.3em] text-ink-muted`}>Big dreams, clear next steps.</p>

      <motion.svg
        viewBox="0 0 400 400" fill="none" className="absolute left-1/2 top-[8%] h-[88%] -translate-x-1/2 overflow-visible text-primary/20"
        initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.1, ease: EASE }}
      >
        <circle cx="200" cy="200" r="190" stroke="currentColor" strokeWidth="1" />
        <ellipse cx="200" cy="200" r="150" ry="190" stroke="currentColor" strokeWidth="1" transform="rotate(24 200 200)" />
      </motion.svg>

      <motion.span
        className="absolute left-[2%] top-[19%] text-olive"
        initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1, rotate: 360 }}
        transition={{ opacity: { duration: 0.6, delay: 0.9 }, scale: { duration: 0.6, delay: 0.9 }, rotate: { duration: 40, ease: 'linear', repeat: Infinity } }}
      >
        <Asterisk strokeWidth={1.4} className="size-9" />
      </motion.span>
      <motion.span
        className="absolute bottom-[14%] right-[2%] text-olive"
        initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1, rotate: -360 }}
        transition={{ opacity: { duration: 0.6, delay: 1.1 }, scale: { duration: 0.6, delay: 1.1 }, rotate: { duration: 60, ease: 'linear', repeat: Infinity } }}
      >
        <Sparkle strokeWidth={1.2} className="size-9" />
      </motion.span>

      <motion.div style={{ y: lift }} className="absolute inset-x-[2%] top-[9%] sm:inset-x-[16%]">
        <motion.div initial={{ opacity: 0, y: 28, rotate: -1 }} animate={{ opacity: 1, y: 0, rotate: -3 }} transition={{ duration: 0.9, delay: 0.35, ease: EASE }}>
          <motion.div {...floatTo(7, 7)} className="rounded-[22px] border border-line bg-surface/95 p-5 shadow-[0_30px_60px_-24px_rgb(15_61_47/0.35)]">
            <div className="flex items-center gap-4">
              <span className="grid size-14 place-items-center rounded-xl bg-deep font-display text-3xl font-medium text-white">T</span>
              <div>
                <p className={`${eyebrow} text-[0.6rem] text-ink-muted`}>Your next chapter</p>
                <p className="font-display text-[1.75rem] italic leading-tight text-deep">Starts here.</p>
              </div>
            </div>
            <div className="mt-5 space-y-2" aria-hidden="true">
              <motion.div className="h-2 origin-left rounded-full bg-primary/15" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.9, ease: EASE }} />
              <motion.div className="h-2 w-3/5 origin-left rounded-full bg-primary/10" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 1, ease: EASE }} />
            </div>
            <ul className="mt-4 divide-y divide-line">
              {rows.map(([n, title, note, done], index) => (
                <motion.li
                  key={n}
                  className="flex items-center gap-3 py-3"
                  initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 1.05 + index * 0.14, ease: EASE }}
                >
                  <span className="w-6 text-xs tabular-nums text-ink-muted">{n}</span>
                  <span className="min-w-0 grow">
                    <span className="block text-sm font-semibold text-ink">{title}</span>
                    <span className="block text-xs text-ink-muted">{note}</span>
                  </span>
                  <motion.span
                    className="grid size-6 place-items-center rounded-full bg-primary-subtle text-primary"
                    initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 26, delay: 1.5 + index * 0.14 }}
                  >
                    {done ? <Check className="size-3.5" strokeWidth={2.5} /> : <ArrowUpRight className="size-3.5" strokeWidth={2.5} />}
                  </motion.span>
                </motion.li>
              ))}
            </ul>
            <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs text-ink-muted">A more informed journey</p>
          </motion.div>
        </motion.div>
      </motion.div>

      <motion.div className="absolute -right-2 top-[6%] hidden sm:block" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, delay: 1.25, ease: EASE }}>
        <motion.div {...floatTo(9, 6, 0.6)} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-raised" style={{ rotate: 4 }}>
          <ArrowUpRight className="size-5 text-olive" />
          <span>
            <span className="block text-[0.65rem] text-ink-muted">Go further</span>
            <span className="block text-sm font-semibold text-ink">Research &amp; discovery</span>
          </span>
        </motion.div>
      </motion.div>

      <motion.div className="absolute bottom-[12%] left-0 hidden sm:block" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, delay: 1.4, ease: EASE }}>
        <motion.div {...floatTo(8, 7.5, 1.2)} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-raised" style={{ rotate: -3 }}>
          <span className="grid size-6 place-items-center rounded-full border-2 border-olive"><span className="size-2 rounded-full bg-olive" /></span>
          <span>
            <span className="block text-[0.65rem] text-ink-muted">Think bigger</span>
            <span className="block text-sm font-semibold text-ink">Opportunities abroad</span>
          </span>
        </motion.div>
      </motion.div>

      <p className="absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap text-[0.65rem] text-ink-muted">An illustrated journey · Scholarship review prototype</p>
    </div>
  );
}

function SiteHeader() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-[84px] w-full max-w-[1240px] items-center justify-between px-5 md:px-8">
        <Link to="/" className="group inline-flex items-center gap-3 whitespace-nowrap text-[1.2rem] font-semibold tracking-[-0.03em] text-deep sm:text-[1.35rem]">
          <motion.span whileHover={{ rotate: -6, scale: 1.05 }} transition={{ type: 'spring', stiffness: 380, damping: 22 }} className="inline-flex"><LogoMark className="size-9" /></motion.span>
          TribalScholar AI
        </Link>
        <nav aria-label="Main" className="flex items-center gap-5 sm:gap-8">
          {/* Hidden on phones: "See how it works" in the hero goes to the same place. */}
          <a href="#overview" className="hidden text-[0.95rem] font-medium text-ink-muted hover:text-ink sm:inline">Overview</a>
          <Link to="/login" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg bg-deep px-5 text-[0.95rem] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-primary active:scale-[0.98]">Sign in</Link>
        </nav>
      </div>
    </header>
  );
}

export function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-page font-landing text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-overlay"
      >
        Skip to main content
      </a>
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1 focus-visible:outline-none">
        <section aria-labelledby="landing-title" className="mx-auto grid w-full max-w-[1240px] items-center gap-10 px-5 pb-14 pt-12 md:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pb-20 lg:pt-14">
          <div>
            <Reveal as="p" className={`${eyebrow} flex items-center gap-2.5 text-deep`}>
              <span aria-hidden="true" className="size-1.5 rounded-full bg-olive" />Opportunity, with a clearer path
            </Reveal>
            <h1 id="landing-title" className={`${display} mt-6 text-[clamp(3rem,7.4vw,5.4rem)] font-medium leading-[0.94] text-deep`}>
              <Line delay={0.1}>Your ambition.</Line>
              <Line delay={0.22}>A world of</Line>
              <Line delay={0.34} className="italic text-olive">possibilities.</Line>
            </h1>
            <Reveal as="p" delay={0.7} className="mt-8 max-w-[34rem] text-[1.075rem] leading-8 text-ink-muted">
              TribalScholar AI is for Scheduled Tribe students applying for the National Fellowship (NFST) or the Overseas Scholarship (NOS).
              Prepare your application in one place and know where it stands at every step.
            </Reveal>
            <Reveal delay={0.85} className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link
                to="/login"
                state={{ mode: 'register' }}
                className="group inline-flex min-h-14 items-center gap-6 rounded-xl bg-deep px-6 text-[1rem] font-semibold text-white shadow-[0_12px_28px_-12px_rgb(15_61_47/0.7)] transition-[background-color,transform] duration-200 hover:bg-primary active:scale-[0.98]"
              >
                Create an applicant account
                <ArrowUpRight aria-hidden="true" className="size-5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
              <a href="#overview" className="group inline-flex items-center gap-2 text-[0.95rem] font-medium text-deep hover:text-primary">
                See how it works
                <ArrowDown aria-hidden="true" className="size-4 transition-transform duration-200 group-hover:translate-y-0.5" />
              </a>
            </Reveal>
            <Reveal as="p" delay={1} className="mt-10 flex items-center gap-2.5 text-sm text-ink-muted">
              <Sparkle aria-hidden="true" className="size-4" strokeWidth={1.4} />Built for applicants. Designed for transparent review.
            </Reveal>
          </div>
          <HeroArt />
        </section>

        <div id="overview" className="scroll-mt-4 border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-[1240px] space-y-24 px-5 py-20 md:px-8 lg:py-28">
            <section aria-labelledby="students-title">
              <Reveal as="div" className="mb-10 max-w-xl" variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } }}>
                <p className={`${eyebrow} text-olive`}>Your journey</p>
                <h2 id="students-title" className={`${display} mt-3 text-[2.4rem] font-medium leading-tight text-deep`}>Made for students like you</h2>
              </Reveal>
              <Scenes />
              <p className="mt-5 text-xs text-ink-muted">Illustrations are inspired by Warli folk art.</p>
            </section>

            <section aria-labelledby="schemes-title">
              <Reveal as="div" className="mb-10 max-w-xl" variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } }}>
                <p className={`${eyebrow} text-olive`}>The schemes</p>
                <h2 id="schemes-title" className={`${display} mt-3 text-[2.4rem] font-medium leading-tight text-deep`}>Two schemes</h2>
              </Reveal>
              <Stagger as="ul" step={0.1} inView className="grid gap-6 md:grid-cols-2">
                {SCHEMES.map((scheme) => (
                  <StaggerItem
                    as="li"
                    key={scheme.code}
                    className="group flex flex-col gap-5 rounded-2xl border border-line bg-page p-7 transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-line-hover hover:shadow-overlay motion-reduce:hover:translate-y-0"
                  >
                    <span className="font-mono text-sm tracking-wider text-olive">{scheme.code}</span>
                    <div className="space-y-3">
                      <h3 className={`${display} text-[1.65rem] font-medium leading-snug text-deep`}>{scheme.name}</h3>
                      <p className="leading-7 text-ink-muted">{scheme.summary}</p>
                    </div>
                    <p className="text-sm text-ink-muted"><span className="font-semibold text-ink">{scheme.programme}</span> · 2026–27 cycle</p>
                    <Link
                      to="/login"
                      state={{ from: { pathname: `/schemes/${scheme.code}` } }}
                      className="mt-auto inline-flex items-center gap-2 text-[0.95rem] font-semibold text-deep hover:text-primary"
                    >
                      Sign in to see full scheme details<span className="sr-only"> for {scheme.code}</span>
                      <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
                    </Link>
                  </StaggerItem>
                ))}
              </Stagger>
            </section>

            <section aria-labelledby="process-title">
              <Reveal as="div" className="mb-12 max-w-xl" variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } }}>
                <p className={`${eyebrow} text-olive`}>The path</p>
                <h2 id="process-title" className={`${display} mt-3 text-[2.4rem] font-medium leading-tight text-deep`}>How it works</h2>
              </Reveal>
              <Stagger as="ol" step={0.12} inView className="grid gap-10 md:grid-cols-4 md:gap-8">
                {STEPS.map(([title, text], index) => (
                  <StaggerItem as="li" key={title} className="relative space-y-3">
                    <span aria-hidden="true" className="font-display text-5xl font-medium italic leading-none text-olive/70">{`0${index + 1}`}</span>
                    {index < STEPS.length - 1 ? (
                      <motion.span
                        aria-hidden="true"
                        className="absolute left-16 right-[-1rem] top-7 hidden h-px origin-left bg-line-strong md:block"
                        initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, amount: 0.8 }} transition={{ duration: 0.7, delay: 0.2 + index * 0.15, ease: EASE }}
                      />
                    ) : null}
                    <h3 className="text-lg font-semibold text-deep">{title}</h3>
                    <p className="text-[0.95rem] leading-7 text-ink-muted">{text}</p>
                  </StaggerItem>
                ))}
              </Stagger>
            </section>

            <section aria-labelledby="prepare-title" className="grid gap-8 border-t border-line pt-14 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div>
                <h2 id="prepare-title" className={`${display} text-[1.9rem] font-medium leading-tight text-deep`}>What to keep ready</h2>
                <p className="mt-3 text-[0.95rem] leading-7 text-ink-muted">Scanned copies as JPG, PNG or PDF, up to 5 MB each. The exact list for each scheme is shown on its page after you sign in.</p>
              </div>
              <Stagger as="ul" step={0.06} inView className="grid gap-x-8 gap-y-3.5 sm:grid-cols-2">
                {DOCUMENTS.map((item) => (
                  <StaggerItem as="li" key={item} className="flex items-start gap-3 text-[0.95rem] text-ink">
                    <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-olive" strokeWidth={1.6} />{item}
                  </StaggerItem>
                ))}
              </Stagger>
            </section>

            <Reveal
              as="section"
              aria-labelledby="trust-title"
              variants={{ hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } } }}
              className="relative overflow-hidden rounded-3xl bg-deep px-8 py-12 text-white md:px-14 md:py-16"
            >
              <svg aria-hidden="true" viewBox="-130 -130 260 260" className="pointer-events-none absolute -right-16 top-1/2 hidden h-[130%] -translate-y-1/2 text-[#efe9d6]/35 md:block">
                <circle r="100" fill="none" stroke="currentColor" strokeWidth="1" />
                <Sun scale={1.3} duration={80} />
                <DanceRing radius={100} count={9} figure={0.42} duration={100} />
              </svg>
              <h2 id="trust-title" className={`${display} relative max-w-2xl text-[2rem] font-medium leading-tight md:text-[2.6rem]`}>
                Approval is a review result, <span className="italic text-deep-ink">not a scholarship award.</span>
              </h2>
              <p className="relative mt-5 max-w-2xl leading-8 text-deep-ink">
                An optional automated check can point out things to look at before you submit. It never changes your application or makes a decision: officers do.
              </p>
            </Reveal>
          </div>
        </div>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-[1240px] px-5 py-6 text-sm text-ink-muted md:px-8">
          Prototype using synthetic data. Official scheme notifications prevail.
        </div>
      </footer>
    </div>
  );
}
