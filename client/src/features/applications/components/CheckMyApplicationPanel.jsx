import { Sparkles } from 'lucide-react';
import { Collapse, Reveal, Stagger, StaggerItem } from '../../../components/motion/index.js';
import { AI_CHECK_STATE, FIXTURE_PROVIDER, describeAiCheckError, describeEvidence, findingLink } from '../aiCheck.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { linkStyles } from '../../../components/ui/styles.js';
import { formatDateTime } from '../fields.js';

const PRIORITY_TEXT = { REVIEW: 'Please check', INFO: 'For your information' };

function Finding({ finding, report, application }) {
  const link = findingLink(finding.target, application);
  const evidence = finding.evidenceIds
    .map((id) => report.evidence.find((item) => item.id === id))
    .filter(Boolean);
  return (
    <StaggerItem as="li" className="space-y-2 py-3" data-testid="ai-finding">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Tag tone={finding.priority === 'REVIEW' ? 'warning' : 'neutral'}>{PRIORITY_TEXT[finding.priority] ?? finding.priority}</Tag>
        {link?.label ? <span className="font-medium text-ink">{link.label}</span> : null}
      </p>
      <p className="text-sm text-ink">{finding.message}</p>
      {evidence.length > 0 ? (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink-muted">
          {evidence.map((item) => <li key={item.id}>{describeEvidence(item, application)}</li>)}
        </ul>
      ) : null}
      {link?.href && link.inScope ? (
        <a className={`text-sm ${linkStyles}`} href={link.href}>Go to {link.label}</a>
      ) : null}
      {link && !link.inScope ? (
        <p className="text-sm text-ink-muted">
          You cannot change this item at the moment. If you think it is wrong, mention it in your note to the officer.
        </p>
      ) : null}
    </StaggerItem>
  );
}

/**
 * Applicant "Check my application" (A5). Presentation only: the page owns the
 * GET/POST calls. Advisory: it never edits fields, never blocks submission and
 * is not a decision. Model text is rendered as plain text only.
 */
export function CheckMyApplicationPanel({ application, report, state, error, loadError, dirty, onRun, onReload }) {
  const running = state === AI_CHECK_STATE.LOADING;
  const failure = error ? describeAiCheckError(error) : null;
  const showReport = report && (state === AI_CHECK_STATE.READY || state === AI_CHECK_STATE.STALE);
  const runLabel = report ? 'Check again' : 'Check my application';

  return (
    <section aria-labelledby="ai-check-heading" aria-busy={running} className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-4">
        <h2 id="ai-check-heading" className="flex items-center gap-2 text-base font-semibold text-ink">
          <Sparkles aria-hidden="true" className="size-4 text-primary" />Check my application<span className="sr-only"> (optional)</span>
        </h2>
        <Tag tone="neutral" aria-hidden="true">Optional</Tag>
      </div>

      <div className="space-y-4 p-5">
        <p className="max-w-reading text-sm text-ink-muted">
          An automated assistant reads your <strong className="font-semibold text-ink">saved</strong> details and documents and points out things to check.
          It does not change anything, it is not a decision, and you can submit without it.
        </p>
        {dirty ? <p role="status" className="text-sm font-medium text-warning-ink">Save your changes first: the check reads the saved application.</p> : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={onRun} disabled={running || dirty}>
            <Sparkles aria-hidden="true" />{running ? 'Checking…' : runLabel}
          </Button>
          {running ? <p role="status" className="text-sm text-ink-muted">Checking your saved application. This can take up to 30 seconds.</p> : null}
        </div>

        {failure ? (
          <Alert
            tone="error"
            title={`${failure.title}.`}
            actions={failure.reload ? <Button variant="secondary" size="sm" onClick={onReload}>Reload application</Button> : null}
          >
            <p>{failure.message}</p>
            {failure.requestId ? <p className="text-ink-muted">Reference: <span className="font-mono">{failure.requestId}</span></p> : null}
          </Alert>
        ) : null}
        {!failure && loadError && !report ? (
          <p className="text-sm text-ink-muted">Your previous check could not be loaded. You can run a new one.</p>
        ) : null}

        <Collapse show={state === AI_CHECK_STATE.STALE}>
          <Alert tone="warning" role="status" data-testid="ai-stale">
            Your application has changed since this check ran, so these results may be out of date. Run the check again.
          </Alert>
        </Collapse>
        {state === AI_CHECK_STATE.ERROR && !failure && report ? (
          <p role="alert" className="text-sm font-medium text-error-ink">The last check did not complete. {describeAiCheckError(null).message}</p>
        ) : null}

        {showReport ? (
          <Reveal className="space-y-3" data-testid="ai-report">
            {report.provider === FIXTURE_PROVIDER ? (
              <Tag tone="neutral">Fixture — not live AI output.</Tag>
            ) : null}
            <p className="text-sm text-ink">{report.summary}</p>
            {report.findings.length > 0 ? (
              <Stagger as="ul" step={0.06} className="divide-y divide-line border-y border-line">
                {report.findings.map((finding, index) => (
                  <Finding key={`${finding.code}-${index}`} finding={finding} report={report} application={application} />
                ))}
              </Stagger>
            ) : (
              <p className="text-sm text-ink">The check found nothing to point out.</p>
            )}
            {report.limitations.length > 0 ? (
              <div className="text-sm text-ink-muted">
                <p className="font-medium text-ink">Limits of this check</p>
                <ul className="list-disc pl-5">
                  {report.limitations.map((text, index) => <li key={index}>{text}</li>)}
                </ul>
              </div>
            ) : null}
            <p className="text-sm text-ink-muted">
              Checked on {formatDateTime(report.generatedAt)}
              {report.cached ? ' · cached result' : ''}. Automated suggestions can be wrong: an officer reviews every application.
            </p>
          </Reveal>
        ) : null}
      </div>
    </section>
  );
}
