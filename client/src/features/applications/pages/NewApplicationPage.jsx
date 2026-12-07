import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DemoPolicyBanner } from '../../schemes/components/DemoPolicyBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../schemes/components/StateViews.jsx';
import { useCreateApplication, useMyApplications, useOpenSchemes } from '../hooks.js';

/**
 * Target of M2's "Start application" link: /applications/new?cycleId=NFST-2026-27.
 * Creating a draft is an explicit click, so reloading this page never creates one.
 */
export function NewApplicationPage() {
  const [params] = useSearchParams();
  const cycleId = params.get('cycleId') ?? '';
  const navigate = useNavigate();
  const schemes = useOpenSchemes();
  const create = useCreateApplication();
  const duplicate = create.error?.status === 409;
  const mine = useMyApplications();
  const existing = duplicate ? mine.data?.find((item) => item.cycleId === cycleId) : null;

  const scheme = schemes.data?.find((item) => item.openCycles.some((cycle) => cycle.id === cycleId));
  const cycle = scheme?.openCycles.find((item) => item.id === cycleId);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-gray-900">Start an application</h1>
      {schemes.isPending ? <LoadingState label="Loading scheme…" /> : null}
      {schemes.isError ? <ErrorState title="The scheme could not be loaded" error={schemes.error} onRetry={() => schemes.refetch()} /> : null}
      {schemes.data && !scheme ? (
        <EmptyState title="This application cycle is not open.">
          <Link to="/schemes" className="text-blue-700 underline">See open schemes</Link>
        </EmptyState>
      ) : null}
      {scheme ? (
        <section className="space-y-3 rounded-md border border-gray-200 bg-white p-4">
          <h2 className="text-lg font-semibold text-gray-900">{scheme.name}</h2>
          <p className="text-sm text-gray-700">{cycle.year} cycle · configuration {cycle.schemeVersion}</p>
          <DemoPolicyBanner label={scheme.demoLabel} />
          <p className="text-sm text-gray-700">You can have one application per scheme and cycle. Your draft is saved only when you click Save.</p>
          {duplicate ? (
            <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p>{create.error.message}</p>
              {existing ? <Link to={`/applications/${existing.id}`} className="font-medium underline">Open your existing application</Link> : null}
            </div>
          ) : null}
          {create.error && !duplicate ? <ErrorState title="The draft could not be created" error={create.error} /> : null}
          <button type="button" disabled={create.isPending || duplicate}
            onClick={() => create.mutate({ schemeCode: scheme.code, cycleId }, { onSuccess: (detail) => navigate(`/applications/${detail.id}`) })}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-400">
            {create.isPending ? 'Creating…' : 'Create draft'}
          </button>
        </section>
      ) : null}
    </main>
  );
}
