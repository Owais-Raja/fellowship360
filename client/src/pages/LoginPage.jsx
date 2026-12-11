import { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, LoaderCircle, Lock, ShieldCheck } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';
import { afterSignInPath } from '../auth/roles.js';
import { Button } from '../components/ui/Button.jsx';
import { ErrorSummary } from '../components/ui/ErrorSummary.jsx';
import { Field, Input } from '../components/ui/Field.jsx';
import { Collapse, Stagger, StaggerItem } from '../components/motion/index.js';
import { cx } from '../components/ui/styles.js';
import { SignInScene } from './landing/SignInScene.jsx';

const FIELD_LABELS = { name: 'Full name', email: 'Email', phone: 'Phone number', password: 'Password' };
const FIELD_IDS = { name: 'auth-name', email: 'auth-email', phone: 'auth-phone', password: 'auth-password' };

const COPY = {
  login: {
    title: 'Sign in',
    intro: 'Use the email address and password of your TribalScholar AI account.',
    submit: 'Sign in',
    pending: 'Signing in…',
    switchPrompt: 'New applicant?',
    switchLabel: 'Create an applicant account'
  },
  register: {
    title: 'Create applicant account',
    intro: 'You only need your name, email and phone number now. You fill in the rest on My profile after you sign in.',
    submit: 'Create account',
    pending: 'Creating account…',
    switchPrompt: 'Already have an account?',
    switchLabel: 'Sign in instead'
  }
};

const REASSURANCE = [
  [Lock, 'Your draft is private until you submit it.'],
  [ShieldCheck, 'Officers decide. The automated check only points things out.'],
  [FileText, 'JPG, PNG or PDF, up to 5 MB each.']
];

/** The deep green panel beside the form: three facts that answer "is this safe?". Desktop only. */
function ReassurancePanel() {
  return (
    <Stagger step={0.07} className="hidden flex-col gap-[18px] bg-deep p-8 text-white lg:flex">
      <StaggerItem as="h2" className="font-display text-[1.75rem] font-medium leading-tight tracking-[-0.01em]">Your application, in one place</StaggerItem>
      <StaggerItem as="p" className="text-deep-ink">Applicants create their own account. Officer accounts are set up separately.</StaggerItem>
      <ul className="grid gap-4">
        {REASSURANCE.map((row) => {
          const [Icon, text] = row;
          return (
            <StaggerItem as="li" key={text} className="flex items-start gap-2.5 text-[0.9375rem] text-deep-ink">
              <Icon aria-hidden="true" className="mt-1 size-4 shrink-0 text-white" />
              {text}
            </StaggerItem>
          );
        })}
      </ul>
      <StaggerItem className="mt-auto pt-4">
        <SignInScene />
      </StaggerItem>
    </Stagger>
  );
}

/** Sign in / Create account as two real radio buttons drawn as a pill, with a sliding white indicator. */
function ModeSwitch({ mode, onChange }) {
  const group = useId();
  const options = [['login', 'Sign in'], ['register', 'Create account']];
  return (
    <div role="radiogroup" aria-label="Sign in or create an account" className="relative grid grid-cols-2 rounded-[10px] bg-surface-muted p-1">
      {options.map(([value, label]) => (
        <label
          key={value}
          className="relative cursor-pointer rounded-[7px] px-2 py-2 text-center text-sm font-medium has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
        >
          <input type="radio" name={group} value={value} checked={mode === value} onChange={() => onChange(value)} className="sr-only" />
          {mode === value ? (
            <motion.span
              layoutId="auth-mode-indicator"
              aria-hidden="true"
              className="absolute inset-0 rounded-[7px] bg-surface shadow-[0_1px_3px_rgb(27_36_32/0.18)]"
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            />
          ) : null}
          <span className={cx('relative z-10 transition-colors duration-150', mode === value ? 'text-ink' : 'text-ink-muted')}>{label}</span>
        </label>
      ))}
    </div>
  );
}

export function LoginPage() {
  const { user, signIn } = useAuth();
  const location = useLocation();
  // The landing page's "Create an applicant account" opens the registration form directly.
  const [mode, setMode] = useState(location.state?.mode === 'register' ? 'register' : 'login');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  // Back to the page that asked for sign-in, otherwise the role's home.
  if (user) return <Navigate to={afterSignInPath(location.state?.from, user)} replace />;

  const copy = COPY[mode];
  const fieldErrors = error?.fields ?? {};

  async function submit(event) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    try { await signIn(mode, input); }
    catch (caught) { setError(caught); }
    finally { setPending(false); }
  }

  const summaryErrors = Object.entries(fieldErrors).map(([field, message]) => ({
    href: FIELD_IDS[field] ? `#${FIELD_IDS[field]}` : undefined,
    text: `${FIELD_LABELS[field] ?? field}: ${message}`
  }));

  const switchMode = (next) => { setMode(next); setError(null); };

  return (
    <section
      aria-labelledby="auth-title"
      className="grid w-full overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-[5fr_6fr]"
    >
      <ReassurancePanel />
      <Stagger step={0.07} delay={0.1} className="grid content-start gap-5 p-6 md:p-8">
        <StaggerItem className="space-y-1">
          {/* Re-keyed on the mode so the heading and intro fade up again when the form switches. */}
          <motion.div key={mode} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }} className="space-y-1">
            <h1 id="auth-title" className="font-display text-[1.9rem] font-medium leading-tight tracking-[-0.02em] text-deep md:text-[2.4rem]">{copy.title}</h1>
            <p className="text-base text-ink-muted">{copy.intro}</p>
          </motion.div>
        </StaggerItem>

        <StaggerItem><ModeSwitch mode={mode} onChange={switchMode} /></StaggerItem>

        <Collapse show={Boolean(error)}>
          {error ? (
            // A short shake draws the eye to a failed attempt (transform only; off under reduced motion).
            <motion.div key={error.message} animate={{ x: [0, -8, 8, -5, 5, 0] }} transition={{ duration: 0.45, ease: 'easeOut' }}>
              <ErrorSummary description={error.message} errors={summaryErrors} />
            </motion.div>
          ) : null}
        </Collapse>

        <StaggerItem as="form" onSubmit={submit}>
          <fieldset disabled={pending} className="space-y-5">
            <legend className="sr-only">{copy.title}</legend>
            <Collapse show={mode === 'register'}>
              <Field id={FIELD_IDS.name} label="Full name" error={fieldErrors.name}>
                <Input name="name" autoComplete="name" required maxLength={120} />
              </Field>
            </Collapse>
            <Field id={FIELD_IDS.email} label="Email" error={fieldErrors.email}>
              <Input name="email" type="email" autoComplete="email" required maxLength={254} spellCheck={false} />
            </Field>
            <Collapse show={mode === 'register'}>
              <Field id={FIELD_IDS.phone} label="Phone number" hint="10 to 15 digits. You can add +91." error={fieldErrors.phone} help="Officers may call this number if something in your application needs clearing up.">
                <Input name="phone" type="tel" autoComplete="tel" inputMode="tel" required={mode === 'register'} maxLength={20} />
              </Field>
            </Collapse>
            <Field
              id={FIELD_IDS.password}
              label="Password"
              hint={mode === 'register' ? 'At least 8 characters.' : undefined}
              error={fieldErrors.password}
            >
              <Input
                name="password"
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'register' ? 8 : 1}
              />
            </Field>
            <Button type="submit" size="lg" fullWidth>
              {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
              {pending ? copy.pending : copy.submit}
            </Button>
          </fieldset>
        </StaggerItem>

        <StaggerItem className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <span>{copy.switchPrompt}</span>
          <Button variant="tertiary" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>
            {copy.switchLabel}
          </Button>
        </StaggerItem>

        <StaggerItem as="p" className="border-t border-line pt-4 text-sm text-ink-muted">
          You stay signed in on this device for up to 2 days. On a shared computer, sign out when you finish. This prototype uses synthetic data only: do not enter real personal details.
        </StaggerItem>
      </Stagger>
    </section>
  );
}
