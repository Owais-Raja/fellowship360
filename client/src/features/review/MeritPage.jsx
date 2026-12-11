import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Field, Select } from '../../components/ui/Field.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { Table, Td, Th } from '../../components/ui/Table.jsx';
import { formatDateTime } from '../../lib/format.js';
import { fieldLabel } from '../applications/fields.js';
import { shortRef } from './caseModel.js';
import { HELP } from './help.jsx';
import { casesQueryKey, meritQueryKey } from './queryKeys.js';

// The server's reason for a case that has not been approved (not a problem to fix, just not ready).
const NOT_APPROVED = 'Scrutiny is not approved';
const retryUnlessClientError = (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2;

/** The illustrative ranking of one cycle's approved applications. Never an award. */
export function MeritPage({ api }) {
  const [params, setParams] = useSearchParams();
  const cases = useQuery({ queryKey: casesQueryKey, queryFn: () => api.queue({}), retry: retryUnlessClientError });

  // One entry per cycle that has any case, with how many are approved (the ones that can be ranked).
  const cycles = useMemo(() => {
    const byCycle = new Map();
    for (const item of Array.isArray(cases.data) ? cases.data : []) {
      if (!item.cycleId) continue;
      const entry = byCycle.get(item.cycleId) ?? { cycleId: item.cycleId, schemeCode: item.schemeCode, approved: 0 };
      if (item.status === 'APPROVED') entry.approved += 1;
      byCycle.set(item.cycleId, entry);
    }
    return [...byCycle.values()].sort((a, b) => b.approved - a.approved || a.cycleId.localeCompare(b.cycleId));
  }, [cases.data]);
  const requested = params.get('cycle');
  const cycle = cycles.find((item) => item.cycleId === requested) ?? cycles[0];

  const merit = useQuery({
    queryKey: meritQueryKey(cycle?.cycleId),
    queryFn: () => api.merit(cycle.cycleId),
    enabled: Boolean(cycle),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: retryUnlessClientError
  });
  const byId = new Map((Array.isArray(cases.data) ? cases.data : []).map((item) => [item.id, item]));
  const nameOf = (applicationId) => byId.get(applicationId)?.applicantName;
  const refOf = (applicationId) => (byId.has(applicationId) ? shortRef(byId.get(applicationId)) : applicationId);
  const rankedFields = merit.data?.ranked?.[0]?.rankingInputs?.map((input) => input.field) ?? [];
  const excluded = merit.data?.excluded ?? [];
  const notApproved = excluded.filter((item) => item.reason === NOT_APPROVED);
  const attention = excluded.filter((item) => item.reason !== NOT_APPROVED);
  const showNames = (merit.data?.ranked ?? []).some((item) => nameOf(item.applicationId))
    || (merit.data?.excluded ?? []).some((item) => nameOf(item.applicationId));

  return (
    <section aria-labelledby="merit-title" className="space-y-6">
      <PageHeader
        title={<span id="merit-title">Merit rankings</span>}
        description="An illustrative ranking of a cycle’s approved applications. It is not an award."
      />
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <span>How to read this page</span>
        <InfoTip label="How to read this page">{HELP.merit}</InfoTip>
      </div>
      {cases.isPending ? <LoadingState label="Loading cycles…" /> : null}
      {cases.isError ? <ErrorState title="The cycles could not be loaded" error={cases.error} onRetry={() => cases.refetch()} /> : null}
      {Array.isArray(cases.data) && cycles.length === 0 ? (
        <EmptyState title="No cycle has any application yet.">
          <p>Rankings appear here once applications are submitted and approved.</p>
        </EmptyState>
      ) : null}
      {cycle ? (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-full max-w-sm">
              <Field id="merit-cycle" label="Cycle">
                <Select value={cycle.cycleId} onChange={(event) => setParams({ cycle: event.target.value }, { replace: true })}>
                  {cycles.map((item) => (
                    <option key={item.cycleId} value={item.cycleId}>{item.schemeCode} · {item.cycleId} ({item.approved} approved)</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Button variant="secondary" disabled={merit.isFetching} onClick={() => merit.refetch()}>
              <RefreshCw aria-hidden="true" />{merit.isFetching ? 'Updating…' : 'Update ranking'}
            </Button>
          </div>

          <div aria-live="polite" className="space-y-6">
            {merit.isPending ? <LoadingState label="Ranking the cycle…" /> : null}
            {merit.isError ? <ErrorState title="The ranking could not be made" error={merit.error} onRetry={() => merit.refetch()} /> : null}
            {merit.data ? (
              <>
                <Alert tone="info">
                  <p className="font-semibold">{merit.data.label}</p>
                  <p>Made {formatDateTime(merit.data.generatedAt)} from the values officers confirmed. Approval is not a scholarship award.</p>
                </Alert>

                <section aria-labelledby="ranked-title" className="space-y-3">
                  <h2 id="ranked-title" className="text-xl font-semibold text-ink">Ranked ({merit.data.ranked.length})</h2>
                  {merit.data.ranked.length ? (
                    <Table caption="Ranked applications" hideCaption stack>
                      <thead>
                        <tr>
                          <Th numeric>Rank</Th><Th>Case</Th>{showNames ? <Th>Applicant</Th> : null}
                          {rankedFields.map((field) => <Th key={field}>{fieldLabel(field)}</Th>)}
                          <Th>Tie</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {merit.data.ranked.map((item) => (
                          <tr key={item.applicationId}>
                            <Td numeric label="Rank">{item.rank}</Td>
                            <Td label="Case">
                              <Link to={`/officer/cases/${encodeURIComponent(item.applicationId)}`} className="font-mono font-bold text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover">{refOf(item.applicationId)}</Link>
                            </Td>
                            {showNames ? <Td label="Applicant">{nameOf(item.applicationId) ?? '—'}</Td> : null}
                            {item.rankingInputs.map((input) => <Td key={input.field} label={fieldLabel(input.field)} className="tabular-nums">{String(input.value)}</Td>)}
                            <Td label="Tie" className="text-ink-muted">{item.tieReason || '—'}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  ) : (
                    <EmptyState title="No application is ranked yet.">
                      <p>Approve cases and confirm their ranking values. They are listed below until then, with the reason.</p>
                    </EmptyState>
                  )}
                </section>

                {attention.length ? (
                  <section aria-labelledby="attention-title" className="space-y-3">
                    <h2 id="attention-title" className="text-xl font-semibold text-ink">Needs attention ({attention.length})</h2>
                    <p className="text-sm text-ink-muted">These cases are not ranked for a reason you can fix, for example a value that must be confirmed again.</p>
                    <ExcludedTable items={attention} refOf={refOf} nameOf={nameOf} showNames={showNames} caption="Cases that are not ranked and need attention" />
                  </section>
                ) : null}
                {notApproved.length ? (
                  <details className="rounded-xl border border-line bg-surface px-5 py-4">
                    <summary className="cursor-pointer text-base font-semibold text-ink">
                      Not approved yet ({notApproved.length})
                      <span className="font-normal text-ink-muted"> · only approved cases are ranked</span>
                    </summary>
                    <div className="mt-3">
                      <ExcludedTable items={notApproved} refOf={refOf} nameOf={nameOf} showNames={showNames} caption="Cases that are not approved yet" />
                    </div>
                  </details>
                ) : null}
                {!attention.length && !notApproved.length ? <p className="text-sm text-ink-muted">Every application in this cycle is ranked.</p> : null}
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

function ExcludedTable({ items, refOf, nameOf, showNames, caption }) {
  return (
    <Table caption={caption} hideCaption stack>
      <thead><tr><Th>Case</Th>{showNames ? <Th>Applicant</Th> : null}<Th>Why it is not ranked</Th></tr></thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.applicationId}>
            <Td label="Case">
              <Link to={`/officer/cases/${encodeURIComponent(item.applicationId)}`} className="font-mono font-bold text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover">{refOf(item.applicationId)}</Link>
            </Td>
            {showNames ? <Td label="Applicant">{nameOf(item.applicationId) ?? '—'}</Td> : null}
            <Td label="Why it is not ranked">{item.reason}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
