import { describe, expect, it } from 'vitest';
import { afterSignInPath, canVisit, homePathFor } from './roles.js';

const applicant = { role: 'APPLICANT' };
const officer = { role: 'OFFICER' };
const admin = { role: 'ADMIN' };

describe('afterSignInPath', () => {
  it('returns to the page the visitor was sent away from when their role may see it', () => {
    expect(afterSignInPath({ pathname: '/applications/abc', search: '?step=documents', hash: '' }, applicant)).toBe('/applications/abc?step=documents');
    expect(afterSignInPath({ pathname: '/officer/review', search: '?status=SUBMITTED' }, officer)).toBe('/officer/review?status=SUBMITTED');
    expect(afterSignInPath({ pathname: '/schemes/NFST' }, admin)).toBe('/schemes/NFST');
  });

  it("sends a user to their own home instead of another role's page", () => {
    // Regression: an officer signing in after an applicant page redirect landed on "You do not have access".
    expect(afterSignInPath({ pathname: '/applications' }, officer)).toBe('/officer/dashboard');
    expect(afterSignInPath({ pathname: '/dashboard' }, admin)).toBe('/officer/dashboard');
    expect(afterSignInPath({ pathname: '/officer/review' }, applicant)).toBe('/dashboard');
  });

  it('never returns to /login and falls back to the role home', () => {
    expect(afterSignInPath({ pathname: '/login' }, applicant)).toBe('/dashboard');
    expect(afterSignInPath(undefined, officer)).toBe(homePathFor(officer));
  });
});

describe('canVisit', () => {
  it('matches the router role guards', () => {
    expect(canVisit('/officer', officer)).toBe(true);
    expect(canVisit('/officers-club', applicant)).toBe(true);
    expect(canVisit('/applications/new', admin)).toBe(false);
    expect(canVisit('/account', applicant)).toBe(true);
    expect(canVisit('/admin', admin)).toBe(true);
    expect(canVisit('/admin', officer)).toBe(false);
    expect(canVisit('/admin', applicant)).toBe(false);
  });
});
