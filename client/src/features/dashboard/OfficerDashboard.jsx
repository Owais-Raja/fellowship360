import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../schemes/components/StateViews.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { OFFICER_QUEUE_PATH, queueHref } from './queueLink.js';

// The third item is `needsAction`: true when the officer has to do something, so a non-zero count is highlighted.
// Corrections open with applicants are waiting on the applicant, not the officer, so they stay plain.
const WORKLOAD = Object.freeze([
  ['awaitingReview', 'Waiting to start review', true],
  ['documentsPendingReview', 'Documents waiting for verification', true],
  ['openDeficiencies', 'Corrections open with applicants', false],
  ['respondedDeficiencies', 'Applicant responses to check', true]
]);

const statusLabel = (status) => STATUS_INFO[status]?.label ?? status;

// Officer home: counts from the server over the cases the officer may see. Each card links to the
// review queue filtered the same way (the card's own queueFilter), so the number and the list agree.
export function OfficerDashboard({ api, queuePath = OFFICER_QUEUE_PATH }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'officer'],
    queryFn: ({ signal }) => api.officer({ signal }),
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });

  const schemes = data ? [...new Set(data.cards.map((card) => card.schemeCode))] : [];

  return (
    <section aria-labelledby="officer-dashboard-title" className="space-y-6">
      <h1 id="officer-dashboard-title" className="text-2xl font-bold text-gray-900">Officer dashboard</h1>
      {isPending ? <LoadingState label="Loading the dashboard…" /> : null}
      {isError ? <ErrorState title="The dashboard could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          <section aria-label="Workload">
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {WORKLOAD.map(([key, label, needsAction]) => (
                <div
                  key={key}
                  className={`rounded-md border p-4 ${needsAction && data.workload[key] > 0 ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'}`}
                >
                  <dt className="text-sm text-gray-600">{label}</dt>
                  <dd className="text-2xl font-bold text-gray-900" data-testid={`workload-${key}`}>{data.workload[key]}</dd>
                </div>
              ))}
            </dl>
          </section>
          {schemes.length === 0 ? <EmptyState title="No submitted applications yet." /> : null}
          {schemes.map((scheme) => (
            <section key={scheme} aria-labelledby={`cards-${scheme}`} className="space-y-2">
              <h2 id={`cards-${scheme}`} className="text-lg font-semibold text-gray-900">{scheme}</h2>
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {data.cards.filter((card) => card.schemeCode === scheme).map((card) => (
                  <li key={`${card.schemeCode}-${card.status}`}>
                    <Link
                      to={queueHref(card.queueFilter, queuePath)}
                      className="group block rounded-md border border-gray-200 bg-white p-4 hover:border-blue-500 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    >
                      <span className="block text-sm text-gray-600">{statusLabel(card.status)}</span>
                      <span className="flex items-baseline justify-between">
                        <span className="text-2xl font-bold text-gray-900">{card.count}</span>
                        <span aria-hidden="true" className="text-sm font-medium text-blue-700 group-hover:underline">View →</span>
                      </span>
                      <span className="sr-only">{card.schemeCode} applications: {statusLabel(card.status)}. Open the filtered queue.</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-xs text-gray-600">
            Scrutiny-approved is not a scholarship award. Drafts are not review cases and are not counted.
          </p>
        </>
      ) : null}
    </section>
  );
}
