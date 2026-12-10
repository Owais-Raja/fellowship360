import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../../../components/motion/index.js';
import { ProgressBar } from '../../../components/ui/ProgressBar.jsx';
import { EASE, dur } from '../../../lib/motion.js';
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/StateViews.jsx';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { buttonStyles, cx, linkStyles } from '../../../components/ui/styles.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { formatDay } from '../../../lib/format.js';
import { useMyApplications, useSchemeNames } from '../hooks.js';
import { applicationAction, applicationTitle, stageForStatus } from '../journey.js';

// Filters answer "what do I have to do?" first. Counts show whether a filter is empty before it is chosen.
const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'action', label: 'Needs action', test: (item) => item.status === 'NEEDS_CORRECTION' },
  { id: 'drafts', label: 'Drafts', test: (item) => item.status === 'DRAFT' },
  { id: 'submitted', label: 'Submitted', test: (item) => item.status !== 'DRAFT' && item.status !== 'NEEDS_CORRECTION' }
];

function FilterChips({ items, value, onChange }) {
  return (
    <div role="group" aria-label="Filter applications" className="flex flex-wrap gap-2">
      {FILTERS.map((filter) => {
        const selected = value === filter.id;
        return (
          <button
            key={filter.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(filter.id)}
            className={cx(
              'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors duration-150',
              selected ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-ink hover:bg-surface-muted'
            )}
          >
            {filter.label}
            <span className="tabular-nums opacity-80">{items.filter(filter.test).length}</span>
          </button>
        );
      })}
    </div>
  );
}

export function MyApplicationsPage() {
  const { data, isPending, isError, error, refetch } = useMyApplications();
  const schemeName = useSchemeNames();
  const [filter, setFilter] = useState('all');
  const visible = data ? data.filter(FILTERS.find((entry) => entry.id === filter).test) : [];
  return (
    <div className="max-w-page space-y-6">
      <PageHeader
        title="My applications"
        description="Every application you have started, with its status and what to do next."
        actions={<Link to="/schemes" className={buttonStyles({ variant: 'primary' })}><ArrowRight aria-hidden="true" />Start a new application</Link>}
      />
      {isPending ? <LoadingState label="Loading your applications…" /> : null}
      {isError ? <ErrorState title="Your applications could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="You have not started an application yet.">
          <Link to="/schemes" className={linkStyles}>Choose a scheme to apply for</Link>
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? <FilterChips items={data} value={filter} onChange={setFilter} /> : null}
      {data && data.length > 0 && visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-ink-muted">No applications match this filter.</p>
      ) : null}
      {visible.length > 0 ? (
        <Reveal>
          <div role="table" aria-label="Your applications">
            <div role="row" className="sr-only">
              <span role="columnheader">Application</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Last updated</span>
              <span role="columnheader">Action</span>
            </div>
            <ul role="rowgroup" className="space-y-4">
              <AnimatePresence initial={false}>
                {visible.map((item) => {
                  const { title, meta } = applicationTitle(item, schemeName);
                  const action = applicationAction(item.status);
                  const journey = stageForStatus(item.status);
                  const needsAction = item.status === 'NEEDS_CORRECTION';
                  return (
                    <motion.li
                      key={item.id}
                      role="row"
                      data-application-id={item.id}
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, transition: { duration: dur.fast } }}
                      transition={{ duration: dur.base, ease: EASE }}
                      className={cx(
                        'flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-surface p-5',
                        needsAction
                          ? 'accent-bar accent-bar-link border-warning-line'
                          : 'border-line shadow-raised transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-hover hover:shadow-overlay motion-reduce:hover:translate-y-0'
                      )}
                    >
                      <div role="cell" className="flex min-w-0 grow flex-col gap-1">
                        <span className="block text-lg font-semibold text-ink">{title}</span>
                        <span className="block text-sm text-ink-muted">
                          {meta} · Updated {formatDay(item.updatedAt)}
                          {item.openDeficiencies > 0 ? (
                            <span className="font-medium text-warning-ink"> · {item.openDeficiencies} correction{item.openDeficiencies === 1 ? '' : 's'} waiting for you</span>
                          ) : null}
                        </span>
                        <ProgressBar value={(journey.index + 1) / 4} label={`Stage ${journey.index + 1} of 4`} className="mt-1.5 h-2 max-w-[260px]" />
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <span role="cell"><StatusBadge status={item.status} /></span>
                        <span role="cell">
                          <Link to={`/applications/${item.id}`} className={buttonStyles({ variant: action.primary ? 'primary' : 'secondary' })}>
                            {action.label}<span className="sr-only">: {item.schemeCode} application</span>
                          </Link>
                        </span>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </div>
        </Reveal>
      ) : null}
    </div>
  );
}
