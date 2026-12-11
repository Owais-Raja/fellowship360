import { Check } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Collapse, Reveal } from '../../../components/motion/index.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/StateViews.jsx';
import { linkStyles } from '../../../components/ui/styles.js';
import { useCreateApplication, useMyApplications, useOpenSchemes } from '../hooks.js';
import { cycleLabel } from '../journey.js';
import { useProfile } from '../../profile/hooks.js';

/**
 * Target of M2's "Start application" link: /applications/new?cycleId=NFST-2026-27.
 * Creating a draft is an explicit click, so reloading this page never creates one.
 */
export function NewApplicationPage() {
  const [params] = useSearchParams();
  const cycleId = params.get('cycleId') ?? '';
  const navigate = useNavigate();
  const schemes = useOpenSchemes();
  const create = useCreateApplication();
  const profile = useProfile();
  // The server is the authority (409 PROFILE_INCOMPLETE); the profile query only lets us say so before the click.
  const profileIncomplete = (profile.data && !profile.data.completeness.complete) || create.error?.code === 'PROFILE_INCOMPLETE';
  const duplicate = create.error?.status === 409 && create.error?.code !== 'PROFILE_INCOMPLETE';
  const mine = useMyApplications();
  const existing = duplicate ? mine.data?.find((item) => item.cycleId === cycleId) : null;

  const scheme = schemes.data?.find((item) => item.openCycles.some((cycle) => cycle.id === cycleId));

  return (
    <div className="max-w-reading space-y-6">
      <PageHeader back={{ to: '/schemes', label: 'All schemes' }} title={scheme ? `Start your ${scheme.code} application` : 'Start an application'} />
      {schemes.isPending ? <LoadingState label="Loading scheme…" /> : null}
      {schemes.isError ? <ErrorState title="The scheme could not be loaded" error={schemes.error} onRetry={() => schemes.refetch()} /> : null}
      {schemes.data && !scheme ? (
        <EmptyState title="This application cycle is not open.">
          <Link to="/schemes" className={linkStyles}>See open schemes</Link>
        </EmptyState>
      ) : null}
      {scheme ? (
        <Reveal as="section" aria-labelledby="new-scheme" className="rounded-xl border-[1.5px] border-primary bg-surface shadow-[0_0_0_3px_var(--color-primary-subtle)]">
          <div className="flex gap-3.5 border-b border-line px-5 py-4">
            <span aria-hidden="true" className="mt-0.5 grid size-[22px] shrink-0 place-items-center rounded-full bg-primary text-white"><Check className="size-3.5" /></span>
            <div className="space-y-1">
              <h2 id="new-scheme" className="text-xl font-semibold text-ink">{scheme.name}</h2>
              <p className="text-sm text-ink-muted">{scheme.code} · {cycleLabel(cycleId)}</p>
            </div>
          </div>
          <div className="space-y-4 px-5 py-4">
            <p className="text-sm font-semibold text-ink">What happens next</p>
            <ol className="space-y-2 text-sm text-ink">
              <li className="flex gap-3"><span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-line-strong text-xs font-semibold text-ink-muted">1</span><span>We create a <b>draft</b>. Only you can see it.</span></li>
              <li className="flex gap-3"><span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-line-strong text-xs font-semibold text-ink-muted">2</span><span>You fill in your details and upload your documents. Your answers are saved when you select Save.</span></li>
              <li className="flex gap-3"><span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-line-strong text-xs font-semibold text-ink-muted">3</span><span>You <b>submit</b> when you are ready. An officer then reviews it.</span></li>
            </ol>
            <p className="text-sm text-ink-muted">You can have one application per scheme and round.</p>
            <Collapse show={duplicate}>
              {duplicate ? (
                <Alert tone="warning" role="alert" actions={existing ? <Link to={`/applications/${existing.id}`} className={linkStyles}>Open your existing application</Link> : null}>
                  <p>{create.error.message}</p>
                </Alert>
              ) : null}
            </Collapse>
            {profileIncomplete ? (
              <Alert tone="warning" role="alert" title="Complete your profile first" actions={<Link to="/account" className={linkStyles}>Go to My profile</Link>}>
                <p>Your name, community, address and education are needed before you can apply. You fill them in once, and every application starts from them.</p>
              </Alert>
            ) : null}
            {create.error && !duplicate && create.error.code !== 'PROFILE_INCOMPLETE' ? <ErrorState title="The draft could not be created" error={create.error} /> : null}
          </div>
          <div className="border-t border-line px-5 py-4">
            <Button
              size="lg"
              disabled={create.isPending || duplicate || profileIncomplete}
              onClick={() => create.mutate({ schemeCode: scheme.code, cycleId }, { onSuccess: (detail) => navigate(`/applications/${detail.id}`) })}
            >
              {create.isPending ? 'Creating…' : 'Create my draft'}
            </Button>
          </div>
        </Reveal>
      ) : null}
    </div>
  );
}
