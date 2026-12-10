import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { buttonStyles } from '../components/ui/styles.js';
import { useAuth } from './AuthContext.js';
import { homePathFor } from './roles.js';

/**
 * Client-side route guard. Display only: the server enforces every permission.
 * Signed-out visitors go to sign-in, which brings them back here afterwards.
 */
export function RequireAuth({ roles }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div role="alert" className="max-w-reading space-y-4">
        <h1 className="text-2xl font-semibold text-ink md:text-3xl">You do not have access to this page.</h1>
        <p className="text-base text-ink-muted">This page belongs to a different kind of account. Everything you can do is on your dashboard.</p>
        <Link to={homePathFor(user)} className={buttonStyles({ variant: 'primary' })}>Go to your dashboard</Link>
      </div>
    );
  }
  return <Outlet />;
}
