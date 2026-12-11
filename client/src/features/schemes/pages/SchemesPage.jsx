import { Link } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext.js';
import { isAdmin, isReviewer } from '../../../auth/roles.js';
import { Stagger } from '../../../components/motion/index.js';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { buttonStyles } from '../../../components/ui/styles.js';
import { useMyApplications } from '../../applications/hooks.js';
import { useSchemes } from '../hooks.js';
import { SchemeCard } from '../components/SchemeCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews.jsx';

export function SchemesPage() {
  const { data, isPending, isError, error, refetch } = useSchemes();
  // Officers use this page as a reference for what a case is checked against; applicants use it to choose a scheme.
  const user = useAuth()?.user;
  const reviewer = isReviewer(user);
  const admin = isAdmin(user);
  // An applicant's own applications decide what each card's button says (start, or carry on).
  const mine = useMyApplications({ enabled: user?.role === 'APPLICANT' });

  return (
    <div data-tour="schemes-page" className="space-y-6">
      <PageHeader
        title={reviewer ? 'Scheme rules' : 'Schemes'}
        description={reviewer
          ? 'The rules and required documents each scheme checks a case against. For reference only; nothing here changes a case.'
          : 'Choose a scheme to see who can apply and which documents you will need.'}
        actions={admin ? <Link to="/admin?tab=schemes" className={buttonStyles({ variant: 'primary' })}>Manage schemes &amp; cycles</Link> : null}
      />

      {isPending ? <LoadingState label="Loading schemes…" /> : null}
      {isError ? <ErrorState title="Schemes could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No schemes are open right now.">Please check again later.</EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <Stagger step={0.07} data-tour="scheme-list" className="grid gap-4 md:grid-cols-2">
          {data.map((scheme) => <SchemeCard key={scheme.code} scheme={scheme} mine={mine.data} />)}
        </Stagger>
      ) : null}
      {data && data.length > 0 && !reviewer ? (
        <p className="max-w-reading rounded-xl border border-info-line bg-info-subtle px-4 py-3 text-sm text-ink">
          <span className="font-semibold">These schemes use demo rules.</span> The official scheme notification always decides.
        </p>
      ) : null}
    </div>
  );
}
