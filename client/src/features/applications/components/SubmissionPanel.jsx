import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Collapse } from '../../../components/motion/index.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Dialog } from '../../../components/ui/Dialog.jsx';
import { SummaryList } from '../../../components/ui/SummaryList.jsx';
import { linkStyles } from '../../../components/ui/styles.js';
import { formatDate } from '../../schemes/explanations.js';
import { FIELDS, describeBlockers, getPath, missingItems, toInputValue, visibleFields } from '../fields.js';

/** Saved value as the applicant would read it ("Postgraduate", "2 Jan 2000"); '' when empty. */
function displayValue(path, value) {
  const field = FIELDS[path];
  const text = toInputValue(value);
  if (text === '') return '';
  if (field?.kind === 'select') return field.options.find(([option]) => option === text)?.[1] ?? text;
  if (field?.kind === 'date') return formatDate(text);
  return text;
}

/** The saved details as a list; with `canChange` each has a Change link that opens the details step at that field. */
export function SavedAnswers({ application, canChange }) {
  const items = visibleFields(application).map((path) => {
    const value = displayValue(path, getPath(application.declaredData, path));
    return {
      key: path,
      term: FIELDS[path]?.label ?? path,
      value: value || <span className="text-ink-muted">Not given</span>,
      action: canChange && application.editableFields.includes(path)
        ? <Link to={{ search: '?step=details', hash: `#field-${path}` }} className={linkStyles}>Change<span className="sr-only"> {FIELDS[path]?.label ?? path}</span></Link>
        : null
    };
  });
  return <SummaryList items={items} />;
}

/** Where a missing item is fixed: its own step, and the exact field or document. */
const missingTo = (item) => ({ search: item.key.startsWith('field:') ? '?step=details' : '?step=documents', hash: item.href });

/**
 * Review and submit a draft. The checklist only helps the applicant; the server repeats every check and its
 * answer is shown. `check` (the optional assistant) sits before the Submit button on purpose, so it is read first.
 * Sending is confirmed in a dialog that says what happens next.
 */
export function SubmissionPanel({ application, dirty, mutation, onConfirm, check }) {
  const [confirming, setConfirming] = useState(false);
  const missing = missingItems(application);
  const blockers = mutation.error?.status === 400 ? describeBlockers(mutation.error.fields, application) : [];
  const disabled = dirty || mutation.isPending || missing.length > 0;
  const documents = application.requirements?.documents ?? [];
  const uploaded = documents.filter((item) => item.documentId).length;

  return (
    <div className="space-y-6">
      <section aria-labelledby="submission-heading" className="rounded-xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <h2 id="submission-heading" className="text-xl font-semibold text-ink">Review and submit</h2>
          <p className="mt-1 text-sm text-ink-muted">Check your saved answers, then submit. An officer reviews every application.</p>
        </div>
        <div className="space-y-5 px-5 py-5">
          {missing.length > 0 ? (
            <Alert tone="warning" title="Still needed before you submit:">
              <ul className="list-disc space-y-1 pl-5">
                {missing.map((item) => <li key={item.key}><Link className={linkStyles} to={missingTo(item)}>{item.text}</Link></li>)}
              </ul>
            </Alert>
          ) : <Alert tone="success">All required details and documents are present.</Alert>}
          <div className="space-y-2">
            <h3 className="text-base font-semibold text-ink">Your answers</h3>
            <SavedAnswers application={application} canChange={!dirty} />
            <p className="text-sm text-ink-muted">
              Documents: {uploaded} of {documents.length} uploaded.{' '}
              <Link to={{ search: '?step=documents' }} className={linkStyles}>Check documents</Link>
            </p>
          </div>
        </div>
      </section>

      {check}

      <section aria-labelledby="send-heading" className="rounded-xl border border-line bg-surface">
        <div className="space-y-4 px-5 py-5">
          <div className="space-y-1">
            <h2 id="send-heading" className="text-xl font-semibold text-ink">Ready to send?</h2>
            <p className="max-w-reading text-sm text-ink-muted">
              After you submit, an officer reviews your application. You cannot change anything unless the officer asks for a correction.
            </p>
          </div>
          <Collapse show={dirty}>
            <Alert tone="warning">Save your changes before submitting.</Alert>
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
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" disabled={disabled} onClick={() => setConfirming(true)}>{mutation.isPending ? 'Sending…' : 'Submit application'}</Button>
            {missing.length > 0 ? <p className="text-sm text-ink-muted">Finish the items above first.</p> : <p className="text-sm text-ink-muted">You will be asked to confirm.</p>}
          </div>
        </div>
        <Dialog
          open={confirming}
          onClose={() => setConfirming(false)}
          title="Submit this application?"
          description="An officer will review it. You cannot edit it after submitting unless an officer asks for a correction."
          actions={(
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>Not yet</Button>
              <Button disabled={disabled} onClick={() => { setConfirming(false); onConfirm(); }}>Yes, submit</Button>
            </>
          )}
        />
      </section>
    </div>
  );
}
