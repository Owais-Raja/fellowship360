import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal, Stagger, StaggerItem } from '../../components/motion/index.js';
import { StatTile } from '../../components/ui/StatTile.jsx';
import { daysUntil } from '../../lib/motion.js';
import { ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { JourneyTracker } from '../../components/ui/JourneyTracker.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { buttonStyles, cx } from '../../components/ui/styles.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { formatDay } from '../../lib/format.js';
import { useOpenSchemes, useSchemeNames } from '../applications/hooks.js';
import { JOURNEY_STAGES, applicationAction, applicationTitle, stageForStatus } from '../applications/journey.js';

/** The soonest closing date among open cycles, as { days, label }, or null if the schemes list is not available. */
function cycleDeadline(schemes, now = new Date()) {
  const cycles = (Array.isArray(schemes) ? schemes : []).flatMap((scheme) => scheme.openCycles ?? []);
  const closing = cycles
    .map((cycle) => ({ cycle, days: daysUntil(cycle.closesOn, now) }))
    .filter((entry) => entry.days !== null)
    .sort((a, b) => a.days - b.days)[0];
  if (!closing) return null;
  const { year } = closing.cycle;
  return { days: closing.days, label: Number.isFinite(year) ? `Days left in ${year}–${String(year + 1).slice(-2)} cycle` : 'Days left in this cycle' };
}

const FIRST_STEPS = [
  ['Choose a scheme', 'NFST for research in India, NOS for study abroad.'],
  ['Fill in your details', 'Only what the scheme asks for.'],
  ['Upload your documents', 'Scans or photos, up to 5 MB each.']
];

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Applicant home: only the caller's own applications. The server decides what is returned
// (hiding things here would not be a privacy control); this screen only displays it.
export function ApplicantDashboard({ api, applicationHref = (id) => `/applications/${encodeURIComponent(id)}` }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'applicant'],
    queryFn: ({ signal }) => api.applicant({ signal }),
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });
  const schemeName = useSchemeNames();
  const deadline = cycleDeadline(useOpenSchemes().data);

  return (
    <section aria-labelledby="applicant-dashboard-title" className="max-w-page space-y-6">
      <PageHeader
        title={<span id="applicant-dashboard-title">My dashboard</span>}
        description="Your scholarship applications and what to do next."
        actions={<Link to="/schemes" className={buttonStyles({ variant: 'secondary' })}>Browse schemes</Link>}
      />
      {isPending ? <LoadingState label="Loading your dashboard…" /> : null}
      {isError ? <ErrorState title="Your dashboard could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
            <StatTile label="Applications" value={data.totals.applications} testId="total-applications" />
            <StatTile
              label="Corrections to make"
              value={data.totals.openCorrections}
              flagged={data.totals.openCorrections > 0}
              icon={data.totals.openCorrections > 0 ? <AlertCircle /> : undefined}
              testId="total-corrections"
            />
            {deadline ? <StatTile label={deadline.label} value={deadline.days} /> : null}
          </dl>
          {data.applications.length === 0 ? (
            <Reveal as="section" aria-labelledby="first-application-title" className="grid gap-5 rounded-xl border border-line bg-surface p-6 shadow-raised">
              <div className="space-y-1">
                <h2 id="first-application-title" className="text-xl font-semibold text-ink">Start your first application</h2>
                <p className="text-ink-muted">You have not started an application yet.</p>
                <p className="text-ink-muted">You can save a draft at any time. Nobody sees it until you submit.</p>
              </div>
              <Stagger as="ol" step={0.06} className="grid gap-3 sm:grid-cols-3">
                {FIRST_STEPS.map(([title, text], index) => (
                  <StaggerItem as="li" key={title} className="flex gap-3 rounded-lg bg-wash p-3.5">
                    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-white">{index + 1}</span>
                    <span className="space-y-0.5"><span className="block text-sm font-semibold text-ink">{title}</span><span className="block text-sm text-ink-muted">{text}</span></span>
                  </StaggerItem>
                ))}
              </Stagger>
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/schemes" className={buttonStyles({ size: 'lg' })}><ArrowRight aria-hidden="true" />Choose a scheme to apply for</Link>
              </div>
            </Reveal>
          ) : (
            <Stagger as="ul" step={0.06} className="space-y-4">
              {data.applications.map((item) => {
                const { title, meta } = applicationTitle(item, schemeName);
                const journey = stageForStatus(item.status);
                const action = applicationAction(item.status);
                return (
                  <StaggerItem as="li" key={item.applicationId}>
                    <article
                      aria-labelledby={`app-${item.applicationId}`}
                      data-needs-action={item.openCorrections > 0 || undefined}
                      className={cx(
                        'rounded-xl border bg-surface',
                        item.openCorrections > 0
                          ? 'accent-bar accent-bar-link border-warning-line'
                          : 'border-line shadow-raised transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-hover hover:shadow-overlay motion-reduce:hover:translate-y-0'
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
                        <div className="min-w-0 space-y-1">
                          <h2 id={`app-${item.applicationId}`} className="text-xl font-semibold text-ink">{title}</h2>
                          <p className="text-sm text-ink-muted">{meta} · Updated {formatDay(item.updatedAt)}</p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="space-y-5 border-t border-line p-5">
                        <JourneyTracker
                          steps={JOURNEY_STAGES}
                          current={journey.index}
                          action={journey.action}
                          outcome={journey.outcome}
                          note={journey.note}
                          label={`Progress of ${title}`}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          {item.openCorrections > 0 ? (
                            <p className="text-sm font-medium text-warning-ink">{plural(item.openCorrections, 'correction')} waiting for you</p>
                          ) : (
                            // What this status means and the next step, reusing the wording of the application page.
                            // Skipped when a correction is waiting: that help text says "items below", which only fits the application page.
                            <p className="max-w-reading text-sm text-ink-muted">{STATUS_INFO[item.status]?.help}</p>
                          )}
                          <Link
                            to={applicationHref(item.applicationId)}
                            className={buttonStyles({ variant: action.primary ? 'primary' : 'secondary' })}
                          >
                            {action.primary ? <ArrowRight aria-hidden="true" /> : null}{action.label}<span className="sr-only">: {item.schemeCode} application</span>
                          </Link>
                        </div>
                      </div>
                    </article>
                  </StaggerItem>
                );
              })}
            </Stagger>
          )}
        </>
      ) : null}
    </section>
  );
}
