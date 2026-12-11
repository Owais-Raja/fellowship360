// Role helpers for the client shell. Display and navigation only:
// the server decides what each role may do.

export const ROLE_LABELS = Object.freeze({ APPLICANT: 'Applicant', OFFICER: 'Officer', ADMIN: 'Admin' });

export const roleLabel = (role) => ROLE_LABELS[role] ?? role;

export const isReviewer = (user) => user?.role === 'OFFICER' || user?.role === 'ADMIN';

export const isAdmin = (user) => user?.role === 'ADMIN';

/** Where each role starts: applicants on their dashboard, reviewers on the officer dashboard, visitors on the landing page. */
export function homePathFor(user) {
  if (!user) return '/';
  return isReviewer(user) ? '/officer/dashboard' : '/dashboard';
}

// Mirrors the role guards in routes/AppRouter.jsx.
const REVIEWER_ONLY = /^\/officer(\/|$)/;
const ADMIN_ONLY = /^\/admin(\/|$)/;
const APPLICANT_ONLY = /^\/(dashboard|applications)(\/|$)/;

/** Whether the client shell would show this path to the user (display only). */
export function canVisit(pathname, user) {
  if (ADMIN_ONLY.test(pathname)) return isAdmin(user);
  if (REVIEWER_ONLY.test(pathname)) return isReviewer(user);
  if (APPLICANT_ONLY.test(pathname)) return user?.role === 'APPLICANT';
  return true;
}

/**
 * After sign-in: the page the visitor was sent away from (set by RequireAuth),
 * if this user's role may see it; otherwise the role's home. Never back to /login itself.
 */
export function afterSignInPath(from, user) {
  if (from?.pathname && from.pathname !== '/login' && canVisit(from.pathname, user)) {
    return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
  }
  return homePathFor(user);
}
