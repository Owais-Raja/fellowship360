import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { StatTile } from '../../components/ui/StatTile.jsx';
import { StatusMix } from '../../components/ui/StatusMix.jsx';
import { Stagger, StaggerItem } from '../../components/motion/index.js';
import { Table, Td, Th } from '../../components/ui/Table.jsx';
import { ArrowRight } from 'lucide-react';
import { buttonStyles, cx, linkStyles } from '../../components/ui/styles.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { useSchemeNames } from '../applications/hooks.js';
import { OFFICER_QUEUE_PATH, queueHref } from './queueLink.js';

// The third item is `needsAction`: true when the officer has to do something, so a non-zero count is highlighted.
// Corrections open with applicants are waiting on the applicant, not the officer, so they stay plain.
const WORKLOAD = Object.freeze([
  ['awaitingReview', 'Waiting to start review', true],
  ['documentsPendingReview', 'Documents waiting for verification', true],
  ['respondedDeficiencies', 'Applicant responses to check', true],
  ['openDeficiencies', 'Corrections open with applicants', false]
]);

const statusLabel = (status) => STATUS_INFO[status]?.label ?? status;

// Officer home: counts from the server over the cases the officer may see. Each count links to the
// review queue filtered the same way (the card's own queueFilter), so the number and the list agree.
export function OfficerDashboard({ api, queuePath = OFFICER_QUEUE_PATH }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'officer'],
    queryFn: ({ signal }) => api.officer({ signal }),
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });
  const schemeName = useSchemeNames();

  const schemes = data ? [...new Set(data.cards.map((card) => card.schemeCode))] : [];

  return (
    <section aria-labelledby="officer-dashboard-title" className="space-y-6">
      <PageHeader
        title={<span id="officer-dashboard-title">Officer dashboard</span>}
        description="Work waiting for you across the schemes you review."
        actions={<Link to={queuePath} className={buttonStyles({ variant: 'primary' })}><ArrowRight aria-hidden="true" />Open the review queue</Link>}
      />
      {isPending ? <LoadingState label="Loading the dashboard…" /> : null}
      {isError ? <ErrorState title="The dashboard could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          <section aria-labelledby="workload-title" className="space-y-4">
            <h2 id="workload-title" className="text-xl font-semibold text-ink">Your workload</h2>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {WORKLOAD.map(([key, label, needsAction]) => (
                <StatTile
                  key={key}
                  label={label}
                  note={needsAction ? null : '(waiting on applicants)'}
                  value={data.workload[key]}
                  flagged={needsAction && data.workload[key] > 0}
                  testId={`workload-${key}`}
                />
              ))}
            </dl>
          </section>

          {schemes.length === 0 ? <EmptyState title="No submitted applications yet." /> : null}
          {schemes.length > 0 ? (
            <Stagger step={0.08} className="grid items-start gap-4 lg:grid-cols-2">
              {schemes.map((scheme) => (
                <StaggerItem as="section" key={scheme} aria-labelledby={`cards-${scheme}`} className="space-y-4 rounded-xl border border-line bg-surface p-5">
                  <div>
                    <h2 id={`cards-${scheme}`} className="text-xl font-semibold text-ink">{scheme}</h2>
                    {schemeName(scheme) ? <p className="text-sm text-ink-muted">{schemeName(scheme)}</p> : null}
                  </div>
                  <StatusMix items={data.cards.filter((card) => card.schemeCode === scheme)} />
                  <Table caption={`${scheme} applications by status`} hideCaption>
                    <thead>
                      <tr><Th>Status</Th><Th numeric>Applications</Th></tr>
                    </thead>
                    <tbody>
                      {data.cards.filter((card) => card.schemeCode === scheme).map((card) => (
                        <tr key={`${card.schemeCode}-${card.status}`}>
                          <Th scope="row" className="font-normal"><StatusBadge status={card.status} /></Th>
                          <Td numeric>
                            <Link to={queueHref(card.queueFilter, queuePath)} className={cx(linkStyles, 'inline-flex min-h-11 min-w-11 items-center justify-end font-semibold')}>
                              <span>{card.count}</span>
                              <span className="sr-only"> {card.schemeCode} applications: {statusLabel(card.status)}. Open the filtered queue.</span>
                            </Link>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </StaggerItem>
              ))}
            </Stagger>
          ) : null}
          <p className="text-sm text-ink-muted">
            Scrutiny-approved is not a scholarship award. Drafts are not review cases and are not counted.
          </p>
        </>
      ) : null}
    </section>
  );
}
