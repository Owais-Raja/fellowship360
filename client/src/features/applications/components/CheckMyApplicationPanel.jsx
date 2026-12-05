import { AI_CHECK_STATE, FIXTURE_PROVIDER, describeAiCheckError, describeEvidence, findingLink } from '../aiCheck.js';
import { formatDateTime } from '../fields.js';

const PRIORITY_TEXT = { REVIEW: 'Please check', INFO: 'For your information' };

function Finding({ finding, report, application }) {
  const link = findingLink(finding.target, application);
  const evidence = finding.evidenceIds
    .map((id) => report.evidence.find((item) => item.id === id))
    .filter(Boolean);
  return (
    <li className="space-y-1 rounded-md border border-gray-200 bg-white p-3" data-testid="ai-finding">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">
        {PRIORITY_TEXT[finding.priority] ?? finding.priority} · {link?.label}
      </p>
      <p className="text-sm text-gray-900">{finding.message}</p>
      {evidence.length > 0 ? (
        <ul className="list-disc pl-5 text-xs text-gray-700">
          {evidence.map((item) => <li key={item.id}>{describeEvidence(item, application)}</li>)}
        </ul>
      ) : null}
      {link?.href && link.inScope ? (
        <a className="text-sm text-blue-700 underline" href={link.href}>Go to {link.label}</a>
      ) : null}
      {link && !link.inScope ? (
        <p className="text-xs text-gray-700">
          You cannot change this item at the moment. If you think it is wrong, mention it in your note to the officer.
        </p>
      ) : null}
    </li>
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
    <section aria-labelledby="ai-check-heading" aria-busy={running} className="space-y-3 rounded-md border border-blue-200 bg-blue-50 p-4">
      <div className="space-y-1">
        <h2 id="ai-check-heading" className="text-lg font-semibold text-blue-950">Check my application (optional)</h2>
        <p className="text-sm text-blue-950">
          An automated assistant reads your <strong>saved</strong> details and documents and points out things to check.
          It does not change anything, it is not a decision, and you can submit without it.
        </p>
      </div>

      {dirty ? <p role="status" className="text-sm text-amber-900">Save your changes first: the check reads the saved application.</p> : null}

      <button type="button" onClick={onRun} disabled={running || dirty}
        className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
        {running ? 'Checking…' : runLabel}
      </button>
      {running ? <p role="status" className="text-sm text-blue-950">Checking your saved application. This can take up to 30 seconds.</p> : null}

      {failure ? (
        <div role="alert" className="space-y-2 rounded-md border border-red-300 bg-white p-3 text-sm text-red-900">
          <p className="font-medium">{failure.title}.</p>
          <p>{failure.message}</p>
          {failure.requestId ? <p className="text-xs">Reference: {failure.requestId}</p> : null}
          {failure.reload ? (
            <button type="button" onClick={onReload} className="rounded-md border border-red-700 px-3 py-1.5 font-medium">Reload application</button>
          ) : null}
        </div>
      ) : null}
      {!failure && loadError && !report ? (
        <p className="text-sm text-gray-700">Your previous check could not be loaded. You can run a new one.</p>
      ) : null}

      {state === AI_CHECK_STATE.STALE ? (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="ai-stale">
          Your application has changed since this check ran, so these results may be out of date. Run the check again.
        </p>
      ) : null}
      {state === AI_CHECK_STATE.ERROR && !failure && report ? (
        <p role="alert" className="text-sm text-red-900">The last check did not complete. {describeAiCheckError(null).message}</p>
      ) : null}

      {showReport ? (
        <div className="space-y-3" data-testid="ai-report">
          {report.provider === FIXTURE_PROVIDER ? (
            <p className="text-xs font-semibold text-purple-900">Fixture — not live AI output.</p>
          ) : null}
          <p className="text-sm text-gray-900">{report.summary}</p>
          {report.findings.length > 0 ? (
            <ul className="space-y-2">
              {report.findings.map((finding, index) => (
                <Finding key={`${finding.code}-${index}`} finding={finding} report={report} application={application} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-800">The check found nothing to point out.</p>
          )}
          {report.limitations.length > 0 ? (
            <div>
              <p className="text-xs font-semibold text-gray-700">Limits of this check</p>
              <ul className="list-disc pl-5 text-xs text-gray-700">
                {report.limitations.map((text, index) => <li key={index}>{text}</li>)}
              </ul>
            </div>
          ) : null}
          <p className="text-xs text-gray-600">
            Checked revision {report.applicationRevision} on {formatDateTime(report.generatedAt)}
            {report.cached ? ' · cached result' : ''}. Automated suggestions can be wrong: an officer reviews every application.
          </p>
        </div>
      ) : null}
    </section>
  );
}
