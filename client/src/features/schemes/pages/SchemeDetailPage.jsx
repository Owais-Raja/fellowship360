import { Reveal, Stagger, StaggerItem } from '../../../components/motion/index.js';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext.js';
import { isAdmin, isReviewer } from '../../../auth/roles.js';
import { BackLink, PageHeader } from '../../../components/ui/PageHeader.jsx';
import { buttonStyles } from '../../../components/ui/styles.js';
import { useMyApplications } from '../../applications/hooks.js';
import { startAction } from '../../applications/applicantModel.js';
import { useScheme } from '../hooks.js';
import { DocumentRequirementsList } from '../components/DocumentRequirementsList.jsx';
import { RuleSummary } from '../components/RuleSummary.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews.jsx';
import { formatDate } from '../explanations.js';

const CYCLE_STATUS_LABELS = { OPEN: 'Open', UPCOMING: 'Upcoming', CLOSED: 'Closed' };

// Application creation belongs to M3; the scheme page only links to it.
export const defaultStartApplicationHref = (cycle) => `/applications/new?cycleId=${encodeURIComponent(cycle.id)}`;

export function SchemeDetailPage({ getStartApplicationHref = defaultStartApplicationHref }) {
  const { code } = useParams();
  const { data: scheme, isPending, isError, error, refetch } = useScheme(code);
  // Officers review applications; only applicants (or visitors) are offered "Start application".
  const user = useAuth()?.user;
  const reviewer = isReviewer(user);
  // An applicant who already started this round is sent to that application, never to a duplicate.
  const mine = useMyApplications({ enabled: user?.role === 'APPLICANT' });
  const admin = isAdmin(user);
  const openCycles = scheme ? scheme.cycles.filter((cycle) => cycle.status === 'OPEN') : [];

  return (
    <div className="space-y-8">
      <BackLink to="/schemes">{reviewer ? 'All scheme rules' : 'All schemes'}</BackLink>

      {isPending ? <LoadingState label="Loading scheme…" /> : null}

      {isError && error?.status === 404 ? (
        <EmptyState title="Scheme not found">
          <p>There is no scheme with the code “{code}”.</p>
        </EmptyState>
      ) : null}
      {isError && error?.status !== 404 ? (
        <ErrorState title="This scheme could not be loaded" error={error} onRetry={() => refetch()} />
      ) : null}

      {scheme ? (
        <>
          <PageHeader
            title={scheme.name}
            meta={reviewer ? `${scheme.code} · configuration ${scheme.version}` : scheme.code}
            description={scheme.description}
            actions={admin ? <Link to="/admin?tab=schemes" className={buttonStyles({ variant: 'secondary' })}>Manage in Admin</Link> : null}
          />

          {reviewer ? null : (
          <Reveal as="section" aria-labelledby="apply" className="rounded-xl border border-line bg-surface px-5 py-4">
            <h2 id="apply" className="text-lg font-semibold text-ink">Apply</h2>
            {openCycles.length === 0 ? (
              <p className="mt-1 text-sm text-ink">No application cycle is open right now. See the cycles below for dates.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {openCycles.map((cycle) => (
                  <li key={cycle.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <p className="text-sm text-ink">
                      <span className="font-medium">{cycle.year} cycle is open</span>
                      <span className="block text-ink-muted">Apply by {formatDate(cycle.closesOn)}.</span>
                    </p>
                    {reviewer ? (
                      <p className="text-sm text-ink-muted">Applicants start applications from their own accounts.</p>
                    ) : getStartApplicationHref ? (
                      (() => {
                        const action = startAction(cycle, mine.data);
                        const existing = action.to !== `/applications/new?cycleId=${encodeURIComponent(cycle.id)}`;
                        return (
                          <Link to={existing ? action.to : getStartApplicationHref(cycle)} className={buttonStyles({ variant: action.primary ? 'primary' : 'secondary' })}>
                            {action.label}<span className="sr-only"> for the {cycle.year} cycle</span>
                          </Link>
                        );
                      })()
                    ) : (
                      <p className="text-sm text-ink-muted">Application creation is not available yet.</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Reveal>
          )}

          <section aria-labelledby="who-can-apply" className="space-y-3">
            <h2 id="who-can-apply" className="text-xl font-semibold text-ink">{reviewer ? 'Who is eligible' : 'Who can apply'}</h2>
            <div className="rounded-xl border border-line bg-surface p-5">
              <RuleSummary rules={scheme.rules} />
            </div>
          </section>

          <section aria-labelledby="documents" className="space-y-3">
            <h2 id="documents" className="text-xl font-semibold text-ink">{reviewer ? 'Documents the applicant must provide' : 'Documents you will need'}</h2>
            <DocumentRequirementsList requirements={scheme.documentRequirements} />
          </section>

          <section aria-labelledby="ranking" className="space-y-2">
            <h2 id="ranking" className="text-xl font-semibold text-ink">How applications are ranked</h2>
            <p className="max-w-reading text-base text-ink">{scheme.meritStrategy?.description}</p>
            <p className="max-w-reading text-sm text-ink-muted">
              Ranking uses values confirmed by an officer, only for applications that are approved after review. A ranking is a
              preview, not an award.
            </p>
          </section>

          <section aria-labelledby="cycles" className="space-y-3">
            <h2 id="cycles" className="text-xl font-semibold text-ink">Application cycles</h2>
            {scheme.cycles.length === 0 ? <p className="text-ink">No application cycles are scheduled.</p> : null}
            {scheme.cycles.length > 0 ? (
              <Stagger as="ul" step={0.05} inView className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                {scheme.cycles.map((cycle) => (
                  <StaggerItem as="li" key={cycle.id} className="space-y-1 px-4 py-3" data-cycle-id={cycle.id}>
                    <p className="font-medium text-ink">
                      {cycle.year} cycle · {CYCLE_STATUS_LABELS[cycle.status] ?? cycle.status}
                    </p>
                    <p className="text-sm text-ink-muted">
                      {formatDate(cycle.opensOn)} – {formatDate(cycle.closesOn)}. Age is calculated on {formatDate(cycle.ageAsOfDate)}.
                    </p>
                  </StaggerItem>
                ))}
              </Stagger>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
