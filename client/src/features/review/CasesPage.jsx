import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Field, Input, Select } from '../../components/ui/Field.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { Table, Td, Th } from '../../components/ui/Table.jsx';
import { buttonStyles, cx } from '../../components/ui/styles.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { formatDay } from '../../lib/format.js';
import { TabNav } from './components/TabNav.jsx';
import { HELP } from './help.jsx';
import { casesQueryKey } from './queryKeys.js';
import { CASE_GROUPS, daysSince, groupOf, matchesSearch, nextStep, shortRef, SORTS, START_STATUSES, waitingLabel } from './caseModel.js';

const SCHEMES = ['NFST', 'NOS'];
const PAGE_SIZE = 10;
const TAB_KEYS = [...Object.keys(CASE_GROUPS), 'all'];
const EMPTY_TEXT = {
  action: ['Nothing needs your action.', 'Every case is decided or waiting on an applicant.'],
  waiting: ['No case is waiting on an applicant.', 'Cases where you asked for a correction appear here until the applicant replies.'],
  decided: ['No case has been decided yet.', 'Approved and rejected cases appear here.'],
  all: ['No applications have been submitted yet.', 'Submitted applications appear here.']
};

/** Every submitted application, filtered, searched, sorted and paged on this screen. */
export function CasesPage({ api }) {
  const [params, setParams] = useSearchParams();
  const deletedCase = useLocation().state?.deletedCase;
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: casesQueryKey,
    queryFn: () => api.queue({}),
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });

  // The address is the state: a link from Today, a colleague's link and Refresh all land on the same list.
  const schemeCode = SCHEMES.includes(params.get('schemeCode')) ? params.get('schemeCode') : '';
  const statusFilter = Object.hasOwn(STATUS_INFO, params.get('status')) && params.get('status') !== 'DRAFT' ? params.get('status') : '';
  const requestedTab = params.get('tab');
  const tab = TAB_KEYS.includes(requestedTab) ? requestedTab : (statusFilter ? 'all' : 'action');
  const query = params.get('q') ?? '';
  const sortKey = Object.hasOwn(SORTS, params.get('sort')) ? params.get('sort') : 'oldest';
  const requestedPage = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const update = (changes, { keepPage = false } = {}) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value); else next.delete(key);
      }
      if (!keepPage) next.delete('page');
      return next;
    }, { replace: true });
  };

  const searched = useMemo(() => (Array.isArray(data) ? data : []).filter((item) => (
    (!schemeCode || item.schemeCode === schemeCode)
    && (!statusFilter || item.status === statusFilter)
    && matchesSearch(item, query)
  )), [data, schemeCode, statusFilter, query]);
  const counts = useMemo(() => ({
    action: searched.filter((item) => groupOf(item.status, Boolean(item.deletionRequestedAt)) === 'action').length,
    waiting: searched.filter((item) => groupOf(item.status, Boolean(item.deletionRequestedAt)) === 'waiting').length,
    decided: searched.filter((item) => groupOf(item.status, Boolean(item.deletionRequestedAt)) === 'decided').length,
    all: searched.length
  }), [searched]);
  const shown = useMemo(
    () => searched.filter((item) => tab === 'all' || groupOf(item.status, Boolean(item.deletionRequestedAt)) === tab).sort(SORTS[sortKey].compare),
    [searched, tab, sortKey]
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  const rows = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const first = shown.length ? (page - 1) * PAGE_SIZE + 1 : 0;

  const tabLink = (key) => {
    const next = new URLSearchParams(params);
    next.set('tab', key);
    next.delete('page');
    return `?${next.toString()}`;
  };
  const filtered = Boolean(query || schemeCode || statusFilter);
  const hasNames = rows.some((item) => item.applicantName);

  return (
    <section aria-labelledby="cases-title" className="space-y-6">
      <PageHeader
        title={<span id="cases-title">Cases</span>}
        description="Every application submitted for review."
      />

      {deletedCase ? <Alert tone="success" role="status">Case {deletedCase} was deleted at the applicant’s request.</Alert> : null}

      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <span>Lists of cases</span>
        <InfoTip label="Lists of cases">{HELP.casesTabs}</InfoTip>
      </div>
      <TabNav
        label="Case lists"
        active={tab}
        items={[
          ...Object.entries(CASE_GROUPS).map(([key, group]) => ({ key, label: group.label, count: counts[key], to: tabLink(key) })),
          { key: 'all', label: 'All', count: counts.all, to: tabLink('all') }
        ]}
      />

      <div role="search" aria-label="Find a case" className="grid items-end gap-4 lg:grid-cols-[minmax(0,1fr)_auto_14rem]">
        <Field id="cases-search" label="Search" help={HELP.caseSearch} hint="By reference, applicant name or scheme." hintHidden>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <Input
              type="search"
              value={query}
              onChange={(event) => update({ q: event.target.value })}
              placeholder="Reference or applicant name"
              className="pl-9"
              autoComplete="off"
            />
          </div>
        </Field>
        <div role="group" aria-labelledby="scheme-filter-label" className="space-y-1.5">
          <p id="scheme-filter-label" className="text-sm font-medium text-ink">Scheme</p>
          <div className="inline-flex overflow-hidden rounded-lg border border-line-strong">
            {['', ...SCHEMES].map((code) => (
              <button
                key={code || 'all'}
                type="button"
                aria-pressed={schemeCode === code}
                onClick={() => update({ schemeCode: code })}
                className={cx(
                  'min-h-11 min-w-14 border-r border-line-strong px-4 text-sm font-medium last:border-r-0',
                  schemeCode === code ? 'bg-primary-subtle font-semibold text-primary' : 'bg-surface text-ink hover:bg-surface-muted'
                )}
              >
                {code || 'All'}
              </button>
            ))}
          </div>
        </div>
        <Field id="cases-sort" label="Sort by">
          <Select value={sortKey} onChange={(event) => update({ sort: event.target.value === 'oldest' ? '' : event.target.value })}>
            {Object.entries(SORTS).map(([key, sort]) => <option key={key} value={key}>{sort.label}</option>)}
          </Select>
        </Field>
      </div>

      {statusFilter ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          Showing only
          <span className="inline-flex items-center gap-1.5 rounded-sm bg-surface-muted px-2 py-0.5 font-medium text-ink">
            {STATUS_INFO[statusFilter].label}
            <button type="button" onClick={() => update({ status: '' })} className="rounded-sm text-ink-muted hover:text-ink" aria-label={`Remove the ${STATUS_INFO[statusFilter].label} filter`}>
              <X aria-hidden="true" className="size-4" />
            </button>
          </span>
        </p>
      ) : null}

      <div aria-live="polite" className="space-y-4">
        {isPending ? <LoadingState label="Loading cases…" /> : null}
        {isError ? <ErrorState title="The cases could not be loaded" error={error} onRetry={() => refetch()} /> : null}
        {Array.isArray(data) && rows.length === 0 ? (
          filtered ? (
            <EmptyState title="No case matches.">
              <p>Try a different search or scheme.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => setParams(tab === 'action' ? {} : { tab }, { replace: true })}>Clear search and filters</Button>
            </EmptyState>
          ) : (
            <EmptyState title={EMPTY_TEXT[tab][0]}>{EMPTY_TEXT[tab][1]}</EmptyState>
          )
        ) : null}
        {Array.isArray(data) && rows.length > 0 ? (
          <div className={cx('transition-opacity', isFetching && 'opacity-70')} aria-busy={isFetching}>
            <Table caption="Cases" hideCaption stack>
              <thead>
                <tr>
                  <Th>Case</Th>
                  {hasNames ? <Th>Applicant</Th> : null}
                  <Th>Status</Th>
                  <Th>Submitted</Th>
                  <Th>Documents verified</Th>
                  <Th>Next step</Th>
                  <Th><span className="sr-only">Open</span></Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => <CaseRow key={item.id} item={item} showName={hasNames} />)}
              </tbody>
            </Table>
          </div>
        ) : null}
        {Array.isArray(data) && shown.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              Showing {first} to {first + rows.length - 1} of {shown.length} {shown.length === 1 ? 'case' : 'cases'}
              {tab === 'action' ? ' that need your action' : ''}
            </p>
            {pages > 1 ? (
              <nav aria-label="Pages of cases" className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => update({ page: page > 2 ? String(page - 1) : '' }, { keepPage: true })}>
                  <ChevronLeft aria-hidden="true" />Previous<span className="sr-only"> page</span>
                </Button>
                <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => update({ page: String(page + 1) }, { keepPage: true })}>
                  Next<span className="sr-only"> page</span><ChevronRight aria-hidden="true" />
                </Button>
              </nav>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function CaseRow({ item, showName }) {
  const step = nextStep(item);
  const days = daysSince(item.submittedAt);
  const total = item.documentsTotal;
  const verified = item.documentsVerified;
  const hasProgress = Number.isFinite(total) && Number.isFinite(verified);
  const started = item.status !== 'SUBMITTED';
  const ref = shortRef(item);
  return (
    <tr>
      <Td label="Case" className="whitespace-nowrap">
        <Link to={`/officer/cases/${encodeURIComponent(item.id)}`} className="font-mono font-bold text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover">{ref}</Link>
      </Td>
      {showName ? <Td label="Applicant">{item.applicantName ?? <span className="text-ink-muted">Not available</span>}</Td> : null}
      <Td label="Status"><StatusBadge status={item.status} /></Td>
      <Td label="Submitted" className="whitespace-nowrap">
        {formatDay(item.submittedAt) || <span className="text-ink-muted">Not recorded</span>}
        {days !== null && step.needsMe ? <span className="block text-ink-muted">{days === 0 ? 'Today' : `${waitingLabel(days)} ago`}</span> : null}
      </Td>
      <Td label="Documents verified" className="whitespace-nowrap">
        {hasProgress && total > 0 && started ? (
          <span className="flex items-center gap-2">
            <span
              role="progressbar"
              aria-label={`${ref} documents verified`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={verified}
              className="h-1.5 w-16 overflow-hidden rounded-full bg-track"
            >
              <span className="block h-full rounded-full bg-primary" style={{ width: `${(verified / total) * 100}%` }} />
            </span>
            <span className="tabular-nums">{verified} of {total}</span>
          </span>
        ) : <span className="text-ink-muted">{started ? '—' : 'Not started'}</span>}
      </Td>
      <Td label="Next step">{step.label}</Td>
      <Td className="text-right md:whitespace-nowrap">
        <Link
          to={`/officer/cases/${encodeURIComponent(item.id)}`}
          className={buttonStyles({ variant: START_STATUSES.includes(item.status) ? 'primary' : 'secondary', size: 'sm' })}
        >
          Open<ArrowRight aria-hidden="true" /><span className="sr-only"> case {ref}</span>
        </Link>
      </Td>
    </tr>
  );
}
