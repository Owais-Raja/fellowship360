import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../schemes/components/StateViews.jsx';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO, formatDateTime } from '../applications/fields.js';

// Applicant home: only the caller's own applications. The server decides what is returned
// (hiding things here would not be a privacy control); this screen only displays it.
export function ApplicantDashboard({ api, applicationHref = (id) => `/applications/${encodeURIComponent(id)}` }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'applicant'],
    queryFn: ({ signal }) => api.applicant({ signal }),
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });

  return (
    <section aria-labelledby="applicant-dashboard-title" className="space-y-4">
      <h1 id="applicant-dashboard-title" className="text-2xl font-bold text-gray-900">My dashboard</h1>
      {isPending ? <LoadingState label="Loading your dashboard…" /> : null}
      {isError ? <ErrorState title="Your dashboard could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:max-w-md">
            <div className="rounded-md border border-gray-200 bg-white p-4">
              <dt className="text-sm text-gray-600">Applications</dt>
              <dd className="text-2xl font-bold text-gray-900" data-testid="total-applications">{data.totals.applications}</dd>
            </div>
            <div className={`rounded-md border p-4 ${data.totals.openCorrections > 0 ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'}`}>
              <dt className="text-sm text-gray-600">Corrections waiting for you</dt>
              <dd className="text-2xl font-bold text-gray-900" data-testid="total-corrections">{data.totals.openCorrections}</dd>
            </div>
          </dl>
          {data.applications.length === 0 ? (
            <EmptyState title="You have not started an application yet.">
              <Link to="/schemes" className="text-blue-700 underline">Choose a scheme to apply for</Link>
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {data.applications.map((item) => (
                <li key={item.applicationId}>
                  <article className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4">
                    <div className="space-y-1">
                      <h2 className="font-semibold text-gray-900">{item.schemeCode} · {item.cycleId}</h2>
                      <p className="text-sm text-gray-600">Updated {formatDateTime(item.updatedAt)}</p>
                      {item.openCorrections > 0 ? (
                        <p className="text-sm font-medium text-amber-900">
                          {item.openCorrections} correction{item.openCorrections === 1 ? '' : 's'} waiting for you
                        </p>
                      ) : (
                        // What this status means and the next step, reusing the wording of the application page.
                        // Skipped when a correction is waiting: that help text says "items below", which only fits the application page.
                        STATUS_INFO[item.status]?.help && <p className="max-w-xl text-sm text-gray-700">{STATUS_INFO[item.status].help}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={item.status} />
                      <Link to={applicationHref(item.applicationId)} className="rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800">
                        Open<span className="sr-only"> {item.schemeCode} application</span>
                      </Link>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}
