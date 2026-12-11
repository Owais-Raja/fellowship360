import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { buttonStyles } from '../../components/ui/styles.js';
import { CaseWorkspace } from './CaseWorkspace.jsx';
import { caseQueryKey, casesQueryKey } from './queryKeys.js';

/** One case at its own address: /officer/cases/:id. Loads the review, then hands it to the workspace. */
export function CasePage({ api, EvidencePanel, AiAnalysisPanel }) {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { data: review, isPending, isError, error, refetch } = useQuery({
    queryKey: caseQueryKey(id),
    queryFn: () => api.review(id),
    refetchOnWindowFocus: false, // never replace what the officer is reading or typing
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });

  // After any change: re-read this case, and mark the lists that count it as out of date.
  const reload = useCallback(async () => {
    const record = await api.review(id);
    queryClient.setQueryData(caseQueryKey(id), record);
    queryClient.invalidateQueries({ queryKey: casesQueryKey });
    queryClient.invalidateQueries({ queryKey: ['dashboard', 'officer'] });
    return record;
  }, [api, id, queryClient]);

  if (isPending) return <LoadingState label="Loading the case…" />;
  if (isError) {
    return error?.status === 404 ? (
      <EmptyState title="This case could not be found.">
        <p>It may have been removed, or the address is wrong.</p>
        <Link to="/officer/cases" className={`${buttonStyles({ variant: 'secondary', size: 'sm' })} mt-3`}>Back to cases</Link>
      </EmptyState>
    ) : (
      <div className="space-y-4">
        <ErrorState title="The case could not be loaded" error={error} onRetry={() => refetch()} />
        <Link to="/officer/cases" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Back to cases</Link>
      </div>
    );
  }
  return <CaseWorkspace key={id} id={id} review={review} reload={reload} api={api} EvidencePanel={EvidencePanel} AiAnalysisPanel={AiAnalysisPanel} />;
}
