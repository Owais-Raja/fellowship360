import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal, Stagger, StaggerItem } from '../../components/motion/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { buttonStyles, cx, linkStyles } from '../../components/ui/styles.js';
import { NextActionCard } from '../applications/components/NextActionCard.jsx';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { daysLeftText, deadlineOf, listMessage } from '../applications/applicantModel.js';
import { useOpenSchemes, useSchemeNames } from '../applications/hooks.js';
import { applicationAction, applicationTitle, cycleLabel } from '../applications/journey.js';
import { formatDay } from '../../lib/format.js';
import { useProfile } from '../profile/hooks.js';

const FIRST_STEPS = [
  ['Choose a scheme', 'NFST for research in India, NOS for study abroad.'],
  ['Fill in your details', 'Only what the scheme asks for.'],
  ['Upload your documents', 'Scans or photos, up to 5 MB each.']
];

const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] ?? '';

/** The one thing to do first: a correction waiting beats a draft; otherwise nothing is the applicant's to do. */
function topPriority(applications) {
  return applications.find((item) => item.status === 'NEEDS_CORRECTION') ?? applications.find((item) => item.status === 'DRAFT') ?? null;
}

// Applicant home: only the caller's own applications. The server decides what is returned
// (hiding things here would not be a privacy control); this screen only displays it.
export function ApplicantDashboard({ api, applicationHref = (id) => `/applications/${encodeURIComponent(id)}` }) {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', 'applicant'],
    queryFn: ({ signal }) => api.applicant({ signal }),
    retry: (count, failure) => !(failure?.status >= 400 && failure?.status < 500) && count < 2
  });
  const schemeName = useSchemeNames();
  const schemes = useOpenSchemes().data;
  const user = useAuth()?.user;
  const applications = data?.applications ?? [];
  const priority = topPriority(applications);
  // A correction waiting for the officer beats everything. Otherwise an unfinished profile comes before a draft,
  // because nobody can start (or send) an application without it.
  const completeness = useProfile().data?.completeness;
  const profileNeeded = Boolean(completeness) && !completeness.complete;
  const correcting = priority?.status === 'NEEDS_CORRECTION';
  const shown = profileNeeded && !correcting ? null : priority;

  return (
    <section aria-labelledby="applicant-dashboard-title" className="space-y-6">
      <div data-tour="dash-header">
      <PageHeader
        title={<span id="applicant-dashboard-title">{user?.name ? `Hello, ${firstName(user.name)}` : 'Home'}</span>}
        description={`${today()}${data ? ` · ${applications.length === 0 ? 'you have not started an application yet' : `you have ${plural(applications.length, 'application')}`}` : ''}`}
        actions={<Link to="/schemes" className={buttonStyles({ variant: 'secondary' })}>Find a scheme</Link>}
      />
      </div>
      {isPending ? <LoadingState label="Loading your home page…" /> : null}
      {isError ? <ErrorState title="Your home page could not be loaded" error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          {shown ? <div data-tour="next-action"><PriorityCard item={shown} schemes={schemes} schemeName={schemeName} href={applicationHref(shown.applicationId)} /></div> : null}
          {profileNeeded && !correcting ? <div data-tour="next-action"><ProfileCard completeness={completeness} /></div> : null}

          {applications.length === 0 ? (
            <Reveal as="section" data-tour="applications" aria-labelledby="first-application-title" className="grid gap-5 rounded-xl border border-line bg-surface p-6 shadow-raised">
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
            <section data-tour="applications" aria-labelledby="mine-heading" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="mine-heading" className="text-xl font-semibold text-ink">Your applications</h2>
                <Link to="/applications" className={cx(linkStyles, 'text-sm')}>See all applications</Link>
              </div>
              <Stagger as="ul" step={0.06} className="space-y-3">
                {applications.map((item) => {
                  const { title, meta } = applicationTitle(item, schemeName);
                  const action = applicationAction(item.status);
                  const open = item.openCorrections ?? 0;
                  const deadline = ['DRAFT', 'NEEDS_CORRECTION'].includes(item.status) ? deadlineOf(item, schemes) : null;
                  // The first application is already the "Do this next" card above, so its row is the quieter button.
                  const quiet = item.applicationId === shown?.applicationId;
                  return (
                    <StaggerItem as="li" key={item.applicationId}>
                      <article aria-labelledby={`app-${item.applicationId}`} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface px-5 py-4 shadow-raised">
                        <div className="min-w-[16rem] flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-3">
                            <h3 id={`app-${item.applicationId}`} className="text-lg font-semibold text-ink">{title}</h3>
                            <StatusBadge status={item.status} audience="APPLICANT" />
                          </div>
                          <p className="text-sm text-ink-muted">
                            {meta}{deadline ? ` · closes ${formatDay(deadline.closesOn)}` : ` · updated ${formatDay(item.updatedAt)}`}
                          </p>
                          <p className="text-sm text-ink">{listMessage({ status: item.status, openDeficiencies: open })}</p>
                        </div>
                        <Link to={applicationHref(item.applicationId)} className={buttonStyles({ variant: action.primary && !quiet ? 'primary' : 'secondary' })}>
                          {quiet && action.primary ? 'Open application' : action.label}
                          {action.primary && !quiet ? <ArrowRight aria-hidden="true" /> : null}
                          <span className="sr-only">: {item.schemeCode} application</span>
                        </Link>
                      </article>
                    </StaggerItem>
                  );
                })}
              </Stagger>
            </section>
          )}

          <section aria-labelledby="award-note" className="rounded-xl border border-line bg-wash px-5 py-4">
            <h2 id="award-note" className="text-base font-semibold text-ink">Approval is not an award</h2>
            <p className="mt-1 text-sm text-ink-muted">
              When an officer approves an application, it means your application passed checking. It is not a scholarship award. Official scheme notifications always decide.
            </p>
          </section>
        </>
      ) : null}
    </section>
  );
}

function ProfileCard({ completeness }) {
  const started = completeness.requiredDone > 1;
  return (
    <NextActionCard
      eyebrow="Do this next"
      tone="act"
      title={started ? 'Finish your profile' : 'Complete your profile to apply'}
      text="Your name, community, address and education. You fill it in once, and every application starts from it. It takes a few minutes."
      meta={`${completeness.requiredDone} of ${completeness.requiredTotal} required sections done`}
    >
      <Link to="/account" className={buttonStyles({ size: 'lg' })}>{started ? 'Continue my profile' : 'Fill in my profile'}<ArrowRight aria-hidden="true" /></Link>
    </NextActionCard>
  );
}

function PriorityCard({ item, schemes, schemeName, href }) {
  const name = schemeName(item.schemeCode) ?? item.schemeCode;
  const deadline = deadlineOf(item, schemes);
  const meta = deadline ? `${item.schemeCode} closes on ${formatDay(deadline.closesOn)} · ${daysLeftText(deadline.days)}` : `${item.schemeCode} · ${cycleLabel(item.cycleId)}`;
  const correcting = item.status === 'NEEDS_CORRECTION';
  const open = item.openCorrections ?? 0;
  return (
    <NextActionCard
      eyebrow="Do this next"
      tone={correcting ? 'act' : 'go'}
      title={correcting ? (open > 0 ? `Fix ${plural(open, 'thing')} the officer asked about` : 'Send your corrections to the officer') : `Finish your ${item.schemeCode} application`}
      text={correcting
        ? `Your ${name} application needs a change from you. When everything is done, you send it back in one step.`
        : `Your ${name} draft is saved. Only you can see it until you submit.`}
      meta={meta}
    >
      <Link to={href} className={buttonStyles({ size: 'lg' })}>
        {correcting ? 'Fix these now' : 'Continue your draft'}<ArrowRight aria-hidden="true" />
        <span className="sr-only">: {item.schemeCode} application</span>
      </Link>
    </NextActionCard>
  );
}
