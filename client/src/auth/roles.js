// Role helpers for the client shell. Display and navigation only:
// the server decides what each role may do.

export const ROLE_LABELS = Object.freeze({ APPLICANT: 'Applicant', OFFICER: 'Officer', ADMIN: 'Admin' });

export const roleLabel = (role) => ROLE_LABELS[role] ?? role;

export const isReviewer = (user) => user?.role === 'OFFICER' || user?.role === 'ADMIN';

/** Where each role starts: applicants on their dashboard, reviewers on the officer dashboard, visitors on the landing page. */
export function homePathFor(user) {
  if (!user) return '/';
  return isReviewer(user) ? '/officer/dashboard' : '/dashboard';
}

/**
 * After sign-in: the page the visitor was sent away from (set by RequireAuth),
 * otherwise the role's home. Never back to /login itself.
 */
export function afterSignInPath(from, user) {
  if (from?.pathname && from.pathname !== '/login') return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
  return homePathFor(user);
}
