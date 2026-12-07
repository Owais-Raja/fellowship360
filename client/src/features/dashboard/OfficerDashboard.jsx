import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../schemes/components/StateViews.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { OFFICER_QUEUE_PATH, queueHref } from './queueLink.js';

const WORKLOAD = Object.freeze([
  ['awaitingReview', 'Waiting to start review'],
  ['documentsPendingReview', 'Documents waiting for verification'],
  ['openDeficiencies', 'Corrections open with applicants'],
  ['respondedDeficiencies', 'Applicant responses to check']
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
              {WORKLOAD.map(([key, label]) => (
                <div key={key} className="rounded-md border border-gray-200 bg-white p-4">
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
                      className="block rounded-md border border-gray-200 bg-white p-4 hover:border-blue-400"
                    >
                      <span className="block text-sm text-gray-600">{statusLabel(card.status)}</span>
                      <span className="block text-2xl font-bold text-gray-900">{card.count}</span>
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
