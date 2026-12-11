import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { StatTile } from '../../components/ui/StatTile.jsx';
import { StatusMix } from '../../components/ui/StatusMix.jsx';
import { Stagger, StaggerItem } from '../../components/motion/index.js';
import { Table, Td, Th } from '../../components/ui/Table.jsx';
import { buttonStyles, cx, linkStyles } from '../../components/ui/styles.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { useSchemeNames } from '../applications/hooks.js';
import { daysSince, nextStep, shortRef, SORTS, START_STATUSES, waitingLabel } from '../review/caseModel.js';
import { casesQueryKey } from '../review/queryKeys.js';
import { OFFICER_QUEUE_PATH, queueHref } from './queueLink.js';

const NEXT_UP = 5;

// Each tile: [key in `workload`, title, what it means, needs the officer?]. Corrections open with
// applicants are waiting on the applicant, not the officer, so they stay plain (never amber).
const WORKLOAD = Object.freeze([
  ['awaitingReview', 'Waiting to start review', 'Submitted or resubmitted. Nobody has opened them yet.', true],
  ['documentsPendingReview', 'Documents to verify', 'Uploaded files you have not checked yet, across cases under review.', true],
  ['respondedDeficiencies', 'Applicant replies to check', 'Applicants answered a correction. Re-check and resolve.', true],
  ['openDeficiencies', 'Waiting on applicants', 'A correction is still open with an applicant. Nothing to do yet.', false]
]);

const statusLabel = (status) => STATUS_INFO[status]?.label ?? status;
const caseHref = (item) => `/officer/cases/${encodeURIComponent(item.id)}`;
const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
const retryUnlessClientError = (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2;

// Officer home. The counts come from the dashboard endpoint and "Next up" from the case list, so each
// number links to the cases behind it and the officer can open the oldest one in a click.
export function OfficerDashboard({ api, reviewApi, queuePath = OFFICER_QUEUE_PATH }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'officer'],
    queryFn: ({ signal }) => api.officer({ signal }),
    retry: retryUnlessClientError
  });
  const cases = useQuery({
    queryKey: casesQueryKey,
    queryFn: () => reviewApi.queue({}),
    enabled: Boolean(reviewApi),
    retry: retryUnlessClientError
  });
  const schemeName = useSchemeNames();

  const schemes = data ? [...new Set(data.cards.map((card) => card.schemeCode))] : [];
  const mine = (Array.isArray(cases.data) ? cases.data : []).filter((item) => nextStep(item).needsMe).sort(SORTS.oldest.compare);
  const oldestToStart = mine.find((item) => START_STATUSES.includes(item.status));
  const oldestReply = mine.find((item) => item.respondedDeficiencies > 0);
  const actionFor = {
    awaitingReview: oldestToStart
      ? <Link to={caseHref(oldestToStart)} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Start with the oldest<ArrowRight aria-hidden="true" /></Link>
      : <Link to={`${queuePath}?tab=action`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>See these cases<ArrowRight aria-hidden="true" /></Link>,
    documentsPendingReview: <Link to={`${queuePath}?tab=action`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>See these cases<ArrowRight aria-hidden="true" /></Link>,
    respondedDeficiencies: oldestReply
      ? <Link to={caseHref(oldestReply)} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Check replies<ArrowRight aria-hidden="true" /></Link>
      : <Link to={`${queuePath}?tab=action`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Check replies<ArrowRight aria-hidden="true" /></Link>
  };

  return (
    <section aria-labelledby="officer-dashboard-title" className="space-y-8">
      <PageHeader
        title={<span id="officer-dashboard-title">Today</span>}
        description={Array.isArray(cases.data) ? `${today()} · ${mine.length === 0 ? 'Nothing needs your action' : `${mine.length} ${mine.length === 1 ? 'case needs' : 'cases need'} your action`}` : today()}
        actions={<Link to={queuePath} className={buttonStyles({ variant: 'primary' })}>All cases<ArrowRight aria-hidden="true" /></Link>}
      />
      {isPending ? <LoadingState label="Loading today…" /> : null}
      {isError ? <ErrorState title="Today could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          <section aria-labelledby="workload-title" className="space-y-4">
            <h2 id="workload-title" className="text-xl font-semibold text-ink">Needs you now</h2>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {WORKLOAD.map(([key, label, description, needsAction]) => (
                <StatTile
                  key={key}
                  label={label}
                  description={description}
                  action={needsAction && data.workload[key] > 0 ? actionFor[key] : null}
                  value={data.workload[key]}
                  flagged={needsAction && data.workload[key] > 0}
                  testId={`workload-${key}`}
                />
              ))}
            </dl>
          </section>

          {reviewApi ? <NextUp cases={cases} mine={mine} queuePath={queuePath} /> : null}

          <section aria-labelledby="stands-title" className="space-y-4">
            <h2 id="stands-title" className="text-xl font-semibold text-ink">Where every case stands</h2>
            {schemes.length === 0 ? <EmptyState title="No submitted applications yet." /> : null}
            {schemes.length > 0 ? (
              <Stagger step={0.08} className="grid items-start gap-4 lg:grid-cols-2">
                {schemes.map((scheme) => (
                  <StaggerItem as="section" key={scheme} aria-labelledby={`cards-${scheme}`} className="space-y-4 rounded-xl border border-line bg-surface p-5">
                    <div>
                      <h3 id={`cards-${scheme}`} className="text-xl font-semibold text-ink">{scheme}</h3>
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
                                <span className="sr-only"> {card.schemeCode} applications: {statusLabel(card.status)}. Open the filtered list.</span>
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
          </section>
          <p className="text-sm text-ink-muted">
            Scrutiny approved is not a scholarship award. Drafts are not review cases and are not counted.
          </p>
        </>
      ) : null}
    </section>
  );
}

/** The oldest cases that need the officer, each one click from open. */
function NextUp({ cases, mine, queuePath }) {
  return (
    <section aria-labelledby="next-up-title" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="next-up-title" className="text-xl font-semibold text-ink">Next up, oldest first</h2>
        {mine.length > NEXT_UP ? <Link to={`${queuePath}?tab=action`} className={cx(linkStyles, 'text-sm')}>See all {mine.length}</Link> : null}
      </div>
      {cases.isPending ? <LoadingState label="Loading the next cases…" /> : null}
      {cases.isError ? <ErrorState title="The list of cases could not be loaded" error={cases.error} onRetry={() => cases.refetch()} /> : null}
      {Array.isArray(cases.data) && mine.length === 0 ? (
        <EmptyState title="You are all caught up.">
          <p>No case needs your action right now.</p>
          <Link to={queuePath} className={cx(buttonStyles({ variant: 'secondary', size: 'sm' }), 'mt-3')}>See all cases</Link>
        </EmptyState>
      ) : null}
      {Array.isArray(cases.data) && mine.length > 0 ? (
        <Table caption="Next cases to work on, oldest first" hideCaption stack>
          <thead>
            <tr><Th>Case</Th><Th>Status</Th><Th>Waiting</Th><Th>What to do</Th><Th><span className="sr-only">Open</span></Th></tr>
          </thead>
          <tbody>
            {mine.slice(0, NEXT_UP).map((item) => {
              const step = nextStep(item);
              const ref = shortRef(item);
              const started = !START_STATUSES.includes(item.status);
              return (
                <tr key={item.id}>
                  <Td label="Case" className="whitespace-nowrap"><span className="font-mono font-bold text-ink">{ref}</span></Td>
                  <Td label="Status"><StatusBadge status={item.status} /></Td>
                  <Td label="Waiting" className="whitespace-nowrap">{waitingLabel(daysSince(item.submittedAt)) || <span className="text-ink-muted">Not recorded</span>}</Td>
                  <Td label="What to do">{step.label}</Td>
                  <Td className="text-right md:whitespace-nowrap">
                    <Link to={caseHref(item)} className={buttonStyles({ variant: started ? 'secondary' : 'primary', size: 'sm' })}>
                      Open<ArrowRight aria-hidden="true" /><span className="sr-only"> case {ref}</span>
                    </Link>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : null}
    </section>
  );
}
