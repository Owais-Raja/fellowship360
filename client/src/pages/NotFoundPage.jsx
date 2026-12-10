import { ArrowRight } from 'lucide-react';
import { Reveal } from '../components/motion/index.js';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';
import { homePathFor } from '../auth/roles.js';
import { buttonStyles } from '../components/ui/styles.js';

/** Shown for any address the app does not know (the catch-all route). */
export function NotFoundPage() {
  const { user } = useAuth();
  return (
    <Reveal className="flex max-w-reading flex-col items-start gap-4 rounded-xl border border-line bg-surface p-5">
      <span aria-hidden="true" className="block text-[5rem] font-semibold leading-none tracking-[-0.02em] text-primary">404</span>
      <h1 className="text-xl font-semibold text-ink">Page not found</h1>
      <p className="text-sm text-ink-muted">
        The address may be mistyped, or the page may have moved. Check the address, or start again from {user ? 'your dashboard' : 'the home page'}.
      </p>
      <Link to={homePathFor(user)} className={buttonStyles({ variant: 'primary' })}>
        <ArrowRight aria-hidden="true" />{user ? 'Go to your dashboard' : 'Go to the home page'}
      </Link>
    </Reveal>
  );
}
