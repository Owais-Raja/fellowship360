import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../../schemes/components/StateViews.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { formatDateTime } from '../fields.js';
import { useMyApplications } from '../hooks.js';

export function MyApplicationsPage() {
  const { data, isPending, isError, error, refetch } = useMyApplications();
  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-gray-900">My applications</h1>
      {isPending ? <LoadingState label="Loading your applications…" /> : null}
      {isError ? <ErrorState title="Your applications could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="You have not started an application yet.">
          <Link to="/schemes" className="text-blue-700 underline">Choose a scheme to apply for</Link>
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <ul className="space-y-3">
          {data.map((item) => (
            <li key={item.id}>
              <article className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4">
                <div className="space-y-1">
                  <h2 className="font-semibold text-gray-900">{item.schemeCode} · {item.cycleId}</h2>
                  <p className="text-sm text-gray-600">Updated {formatDateTime(item.updatedAt)}</p>
                  {item.openDeficiencies > 0 ? <p className="text-sm font-medium text-amber-900">{item.openDeficiencies} correction{item.openDeficiencies === 1 ? '' : 's'} waiting for you</p> : null}
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={item.status} />
                  <Link to={`/applications/${item.id}`} className="rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800">
                    Open<span className="sr-only"> {item.schemeCode} application</span>
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
