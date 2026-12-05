import { useSchemes } from '../hooks.js';
import { SchemeCard } from '../components/SchemeCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews.jsx';

export function SchemesPage() {
  const { data, isPending, isError, error, refetch } = useSchemes();

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Scholarship schemes</h1>
        <p className="text-gray-700">Choose a scheme to see who can apply and which documents you will need.</p>
      </header>

      {isPending ? <LoadingState label="Loading schemes…" /> : null}
      {isError ? <ErrorState title="Schemes could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No schemes are open right now.">Please check again later.</EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.map((scheme) => <SchemeCard key={scheme.code} scheme={scheme} />)}
        </div>
      ) : null}
    </main>
  );
}
