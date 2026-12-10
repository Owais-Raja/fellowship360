import { Stagger } from '../../../components/motion/index.js';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { useSchemes } from '../hooks.js';
import { SchemeCard } from '../components/SchemeCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews.jsx';

export function SchemesPage() {
  const { data, isPending, isError, error, refetch } = useSchemes();

  return (
    <div className="max-w-page space-y-6">
      <PageHeader
        title="Scholarship schemes"
        description="Choose a scheme to see who can apply and which documents you will need."
      />

      {isPending ? <LoadingState label="Loading schemes…" /> : null}
      {isError ? <ErrorState title="Schemes could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No schemes are open right now.">Please check again later.</EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <Stagger step={0.07} className="grid gap-4 md:grid-cols-2">
          {data.map((scheme) => <SchemeCard key={scheme.code} scheme={scheme} />)}
        </Stagger>
      ) : null}
    </div>
  );
}
