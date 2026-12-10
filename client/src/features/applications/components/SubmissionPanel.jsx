import { useState } from 'react';
import { Collapse } from '../../../components/motion/index.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Dialog } from '../../../components/ui/Dialog.jsx';
import { SummaryList } from '../../../components/ui/SummaryList.jsx';
import { linkStyles } from '../../../components/ui/styles.js';
import { formatDate } from '../../schemes/explanations.js';
import { FIELDS, describeBlockers, formatDateTime, getPath, missingItems, openDeficiencies, toInputValue, visibleFields } from '../fields.js';

const OUTCOME_TEXT = {
  PASS: 'The configured rules were met by the details you declared.',
  FAIL: 'One or more configured rules were not met by the details you declared.',
  UNKNOWN: 'Some rules could not be checked from the details you declared.'
};

/** Saved value as the applicant would read it ("Postgraduate", "2 Jan 2000"); '' when empty. */
function displayValue(path, value) {
  const field = FIELDS[path];
  const text = toInputValue(value);
  if (text === '') return '';
  if (field?.kind === 'select') return field.options.find(([option]) => option === text)?.[1] ?? text;
  if (field?.kind === 'date') return formatDate(text);
  return text;
}

/** "Check your answers": the saved details, each with a Change link to its field. */
function SavedAnswers({ application, canChange }) {
  const items = visibleFields(application).map((path) => {
    const value = displayValue(path, getPath(application.declaredData, path));
    return {
      key: path,
      term: FIELDS[path]?.label ?? path,
      value: value || <span className="text-ink-muted">Not given</span>,
      action: canChange && application.editableFields.includes(path)
        ? <a href={`#field-${path}`} className={linkStyles}>Change<span className="sr-only"> {FIELDS[path]?.label ?? path}</span></a>
        : null
    };
  });
  const documents = application.requirements?.documents ?? [];
  const uploaded = documents.filter((item) => item.documentId).length;
  return (
    <div className="space-y-2">
      <h3 className="text-base font-semibold text-ink">Your saved details</h3>
      <SummaryList items={items} />
      <p className="text-sm text-ink-muted">
        Documents: {uploaded} of {documents.length} uploaded.{' '}
        <a href={`#document-${documents[0]?.type ?? ''}`} className={linkStyles}>Check documents</a>
      </p>
    </div>
  );
}

/**
 * Review and submit (DRAFT) or resubmit (NEEDS_CORRECTION). The checklist only
 * helps the applicant; the server repeats every check and its answer is shown.
 * Sending is confirmed in a dialog.
 */
export function SubmissionPanel({ application, dirty, mutation, onConfirm }) {
  const [confirming, setConfirming] = useState(false);
  const resubmit = application.status === 'NEEDS_CORRECTION';
  const missing = resubmit ? [] : missingItems(application);
  const open = resubmit ? openDeficiencies(application) : [];
  const blockers = mutation.error?.status === 400 ? describeBlockers(mutation.error.fields, application) : [];
  const disabled = dirty || mutation.isPending || open.length > 0;
  const sendLabel = resubmit ? 'Resubmit application' : 'Submit application';

  if (!['DRAFT', 'NEEDS_CORRECTION'].includes(application.status)) {
    return (
      <section aria-labelledby="submission-heading" className="space-y-3 rounded-xl border border-line bg-surface px-5 py-4">
        <h2 id="submission-heading" className="text-xl font-semibold text-ink">Submission</h2>
        {application.submittedAt ? <p className="text-sm text-ink">Submitted on {formatDateTime(application.submittedAt)}.</p> : null}
        {application.evaluation ? (
          <p className="text-sm text-ink" data-testid="evaluation-note">
            Rule check recorded: {OUTCOME_TEXT[application.evaluation.outcome] ?? application.evaluation.outcome} An officer reviews every
            application; this is not a decision.
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-labelledby="submission-heading" className="rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-5 py-4">
        <h2 id="submission-heading" className="text-xl font-semibold text-ink">{resubmit ? 'Send your corrections' : 'Review and submit'}</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {resubmit
            ? 'When every correction has a response, send the application back to the officer.'
            : 'Check your saved details, then submit. An officer reviews every application.'}
        </p>
      </div>
      <div className="space-y-5 px-5 py-5">
        {!resubmit && missing.length > 0 ? (
          <Alert tone="warning" title="Still needed before you submit:">
            <ul className="list-disc space-y-1 pl-5">
              {missing.map((item) => <li key={item.key}><a className={linkStyles} href={item.href}>{item.text}</a></li>)}
            </ul>
          </Alert>
        ) : null}
        {!resubmit && missing.length === 0 ? (
          <Alert tone="success">All required details and documents are present.</Alert>
        ) : null}
        {resubmit && open.length > 0 ? (
          <Alert tone="warning">Respond to every correction before resubmitting ({open.length} still open).</Alert>
        ) : null}

        {!resubmit ? <SavedAnswers application={application} canChange={!dirty} /> : null}

        <Collapse show={dirty}>
          <Alert tone="warning">Save your changes before {resubmit ? 'resubmitting' : 'submitting'}.</Alert>
        </Collapse>
        {blockers.length > 0 ? (
          <Alert tone="error" title={mutation.error.message}>
            <ul className="list-disc pl-5">{blockers.map((item) => <li key={item.key}>{item.text}</li>)}</ul>
          </Alert>
        ) : null}
        {mutation.error && mutation.error.status !== 400 ? (
          <Alert tone="error">
            {mutation.error.status === 409 ? 'This application changed since you opened it. Reload the page and try again.' : mutation.error.message}
            {mutation.error.requestId ? ` (Reference: ${mutation.error.requestId})` : ''}
          </Alert>
        ) : null}
      </div>
      <div className="border-t border-line px-5 py-4">
        <Button size="lg" disabled={disabled} onClick={() => setConfirming(true)}>
          {mutation.isPending ? 'Sending…' : sendLabel}
        </Button>
      </div>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={resubmit ? 'Send your corrections?' : 'Submit this application?'}
        description={resubmit
          ? 'Your corrections go to the officer. You cannot change them afterwards.'
          : 'You cannot edit it after submitting unless an officer asks for a correction.'}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>
            <Button disabled={disabled} onClick={() => { setConfirming(false); onConfirm(); }}>
              {resubmit ? 'Yes, resubmit' : 'Yes, submit'}
            </Button>
          </>
        )}
      />
    </section>
  );
}
