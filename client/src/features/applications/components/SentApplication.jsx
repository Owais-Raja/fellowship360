import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert.jsx';
import { cx } from '../../../components/ui/styles.js';
import { READ_TABS, statusMessage } from '../applicantModel.js';
import { formatDateTime } from '../fields.js';
import { SavedAnswers } from './SubmissionPanel.jsx';
import { DocumentsSection } from './DocumentsSection.jsx';
import { Timeline } from './Timeline.jsx';

const OUTCOME_TEXT = {
  PASS: 'The configured rules were met by the details you declared.',
  FAIL: 'One or more configured rules were not met by the details you declared.',
  UNKNOWN: 'Some rules could not be checked from the details you declared.'
};

/**
 * An application that is with the officer or finished: it is read only. It says what the status means (with the
 * officer's reason on a rejection), then offers Summary, Documents and History, each with its own address.
 */
export function SentApplication({ application, tab, hrefFor, justSent }) {
  const message = statusMessage(application);
  return (
    <div className="space-y-6">
      {justSent ? (
        <Alert tone="success" role="status" title={`Submitted${application.submittedAt ? ` on ${formatDateTime(application.submittedAt)}` : ''}`}>
          <p>An officer will review it. You do not need to do anything now. We will show it here if the officer asks for a correction.</p>
        </Alert>
      ) : null}
      {message ? (
        <Alert tone={message.tone} role={message.tone === 'error' ? 'status' : undefined} title={message.title} data-testid="status-message">
          <p>{message.text}</p>
          {message.reason ? <blockquote className="mt-1 whitespace-pre-line rounded-lg border-l-4 border-error bg-surface px-4 py-2.5 text-ink">{message.reason}</blockquote> : null}
        </Alert>
      ) : null}

      <nav aria-label="Sections of this application" className="border-b border-line">
        <ul className="-mb-px flex flex-wrap gap-x-1">
          {READ_TABS.map((item) => (
            <li key={item.id}>
              <Link
                to={hrefFor(item.id)}
                replace
                aria-current={item.id === tab ? 'page' : undefined}
                className={cx('inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium transition-colors', item.id === tab ? 'border-primary font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink')}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === 'summary' ? (
        <section aria-labelledby="summary-heading" className="space-y-4 rounded-xl border border-line bg-surface px-5 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="summary-heading" className="text-xl font-semibold text-ink">What you submitted</h2>
            <span className="text-sm text-ink-muted">Read only</span>
          </div>
          <SavedAnswers application={application} canChange={false} />
          {application.submittedAt ? <p className="text-sm text-ink">Submitted on {formatDateTime(application.submittedAt)}.</p> : null}
          {application.evaluation ? (
            <p className="text-sm text-ink" data-testid="evaluation-note">
              Rule check recorded: {OUTCOME_TEXT[application.evaluation.outcome] ?? application.evaluation.outcome} An officer reviews every
              application; this is not a decision.
            </p>
          ) : null}
        </section>
      ) : null}
      {tab === 'documents' ? <DocumentsSection application={application} uploadEnabled={false} /> : null}
      {tab === 'history' ? <Timeline entries={application.timeline} audience="APPLICANT" /> : null}
    </div>
  );
}
