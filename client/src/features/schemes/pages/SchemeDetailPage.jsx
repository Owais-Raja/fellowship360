import { Link, useParams } from 'react-router-dom';
import { useScheme } from '../hooks.js';
import { DemoPolicyBanner } from '../components/DemoPolicyBanner.jsx';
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

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4">
      <Link to="/schemes" className="text-sm font-medium text-blue-700 underline">
        ← All schemes
      </Link>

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
          <header className="space-y-2">
            <h1 className="text-2xl font-bold text-gray-900">{scheme.name}</h1>
            <p className="text-xs text-gray-600">
              {scheme.code} · configuration {scheme.version}
            </p>
            <DemoPolicyBanner label={scheme.demoLabel} />
            {scheme.description ? <p className="text-gray-700">{scheme.description}</p> : null}
          </header>

          <section aria-labelledby="who-can-apply" className="space-y-2">
            <h2 id="who-can-apply" className="text-lg font-semibold text-gray-900">Who can apply</h2>
            <RuleSummary rules={scheme.rules} />
          </section>

          <section aria-labelledby="documents" className="space-y-2">
            <h2 id="documents" className="text-lg font-semibold text-gray-900">Documents you will need</h2>
            <DocumentRequirementsList requirements={scheme.documentRequirements} />
          </section>

          <section aria-labelledby="ranking" className="space-y-1">
            <h2 id="ranking" className="text-lg font-semibold text-gray-900">How applications are ranked</h2>
            <p className="text-gray-700">{scheme.meritStrategy?.description}</p>
            <p className="text-sm text-gray-600">
              Ranking uses values confirmed by an officer, only for applications that pass scrutiny. A ranking is a
              preview, not an award.
            </p>
          </section>

          <section aria-labelledby="cycles" className="space-y-2">
            <h2 id="cycles" className="text-lg font-semibold text-gray-900">Application cycles</h2>
            {scheme.cycles.length === 0 ? <p className="text-gray-700">No application cycles are scheduled.</p> : null}
            <ul className="space-y-3">
              {scheme.cycles.map((cycle) => (
                <li key={cycle.id} className="rounded-md border border-gray-200 p-3" data-cycle-id={cycle.id}>
                  <p className="font-medium text-gray-900">
                    {cycle.year} cycle · {CYCLE_STATUS_LABELS[cycle.status] ?? cycle.status}
                  </p>
                  <p className="text-sm text-gray-700">
                    {formatDate(cycle.opensOn)} – {formatDate(cycle.closesOn)}. Age is calculated on {formatDate(cycle.ageAsOfDate)}.
                  </p>
                  {cycle.status === 'OPEN' && getStartApplicationHref ? (
                    <Link
                      to={getStartApplicationHref(cycle)}
                      className="mt-2 inline-block rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800"
                    >
                      Start application<span className="sr-only"> for the {cycle.year} cycle</span>
                    </Link>
                  ) : null}
                  {cycle.status === 'OPEN' && !getStartApplicationHref ? <p className="mt-2 text-sm text-gray-600">Application creation is not available yet.</p> : null}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </main>
  );
}
