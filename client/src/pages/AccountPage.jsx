import { LogOut, UserRound } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';
import { isReviewer, roleLabel } from '../auth/roles.js';
import { Reveal } from '../components/motion/index.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { SummaryList } from '../components/ui/SummaryList.jsx';
import { Tag } from '../components/ui/Tag.jsx';
import { buttonStyles } from '../components/ui/styles.js';
import { useSignOut } from '../components/useSignOut.js';
import { ProfilePage } from '../features/profile/ProfilePage.jsx';

function initialsOf(name) {
  return name.trim().split(/\s+/).map((part, index, parts) => (index === 0 || index === parts.length - 1 ? part[0] : '')).join('').toUpperCase() || '?';
}

export function AccountPage() {
  const { user } = useAuth();
  const signOut = useSignOut();
  if (!user) return <Navigate to="/login" replace />;
  const reviewer = isReviewer(user);
  // Applicants fill in their details here; officers and admins have no profile, only account facts.
  if (!reviewer) return <ProfilePage />;

  return (
    <div className="max-w-page space-y-6">
      <PageHeader title="My account" description={`Signed in as ${user.name}.`} />

      <Reveal>
        <section aria-labelledby="account-name" className="max-w-[35rem] space-y-5 rounded-xl border border-line bg-surface p-5 shadow-raised">
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-subtle text-xl font-semibold text-primary">
              {initialsOf(user.name)}
            </span>
            <div className="min-w-0 space-y-1">
              <h2 id="account-name" className="truncate text-xl font-semibold text-ink">{user.name}</h2>
              {user.email ? <p className="truncate text-ink-muted">{user.email}</p> : null}
            </div>
          </div>
          <SummaryList
            items={[
              { key: 'role', term: 'Role', value: <Tag tone="neutral" icon={<UserRound />}>{roleLabel(user.role)}<span className="sr-only"> account</span></Tag> },
              { key: 'session', term: 'Session', value: 'You stay signed in on this device for up to 2 days, or until you sign out.' },
              {
                key: 'details',
                term: 'Details',
                value: reviewer
                  ? 'Officer and admin accounts are set up by the scheme team. Contact them to change these details.'
                  : 'You cannot change these details in this prototype.'
              }
            ]}
          />
          <div>
            <button type="button" onClick={signOut} className={buttonStyles({ variant: 'secondary' })}>
              <LogOut aria-hidden="true" />Sign out
            </button>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
