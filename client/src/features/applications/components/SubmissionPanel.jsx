import { useState } from 'react';
import { describeBlockers, formatDateTime, missingItems, openDeficiencies } from '../fields.js';

const OUTCOME_TEXT = {
  PASS: 'The configured rules were met by the details you declared.',
  FAIL: 'One or more configured rules were not met by the details you declared.',
  UNKNOWN: 'Some rules could not be checked from the details you declared.'
};

/**
 * Review and submit (DRAFT) or resubmit (NEEDS_CORRECTION). The checklist only
 * helps the applicant; the server repeats every check and its answer is shown.
 */
export function SubmissionPanel({ application, dirty, mutation, onConfirm }) {
  const [confirming, setConfirming] = useState(false);
  const resubmit = application.status === 'NEEDS_CORRECTION';
  const missing = resubmit ? [] : missingItems(application);
  const open = resubmit ? openDeficiencies(application) : [];
  const blockers = mutation.error?.status === 400 ? describeBlockers(mutation.error.fields, application) : [];
  const disabled = dirty || mutation.isPending || open.length > 0;

  if (!['DRAFT', 'NEEDS_CORRECTION'].includes(application.status)) {
    return (
      <section aria-labelledby="submission-heading" className="space-y-2">
        <h2 id="submission-heading" className="text-lg font-semibold text-gray-900">Submission</h2>
        {application.submittedAt ? <p className="text-sm text-gray-700">Submitted on {formatDateTime(application.submittedAt)}.</p> : null}
        {application.evaluation ? (
          <p className="text-sm text-gray-700" data-testid="evaluation-note">
            Rule check recorded ({application.evaluation.outcome}): {OUTCOME_TEXT[application.evaluation.outcome]} An officer reviews every
            application; this is not a decision.
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-labelledby="submission-heading" className="space-y-3">
      <h2 id="submission-heading" className="text-lg font-semibold text-gray-900">{resubmit ? 'Send your corrections' : 'Review and submit'}</h2>
      {!resubmit && missing.length > 0 ? (
        <div className="rounded-md border border-gray-200 p-3">
          <p className="text-sm font-medium text-gray-900">Still needed before you submit:</p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {missing.map((item) => <li key={item.key}><a className="text-blue-700 underline" href={item.href}>{item.text}</a></li>)}
          </ul>
        </div>
      ) : null}
      {!resubmit && missing.length === 0 ? <p className="text-sm text-gray-700">All required details and documents are present.</p> : null}
      {resubmit && open.length > 0 ? <p className="text-sm text-amber-900">Respond to every correction before resubmitting ({open.length} still open).</p> : null}
      {dirty ? <p className="text-sm text-amber-900">Save your changes before {resubmit ? 'resubmitting' : 'submitting'}.</p> : null}
      {blockers.length > 0 ? (
        <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-medium">{mutation.error.message}</p>
          <ul className="mt-1 list-disc pl-5">{blockers.map((item) => <li key={item.key}>{item.text}</li>)}</ul>
        </div>
      ) : null}
      {mutation.error && mutation.error.status !== 400 ? (
        <p role="alert" className="text-sm text-red-700">
          {mutation.error.status === 409 ? 'This application changed since you opened it. Reload the page and try again.' : mutation.error.message}
          {mutation.error.requestId ? ` (Reference: ${mutation.error.requestId})` : ''}
        </p>
      ) : null}
      {confirming ? (
        <div className="space-y-2 rounded-md border border-blue-300 bg-blue-50 p-3">
          <p className="text-sm text-blue-950">
            {resubmit ? 'Send your corrections to the officer? You cannot change them afterwards.' : 'Submit this application? You cannot edit it after submitting unless an officer asks for a correction.'}
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={disabled} onClick={() => { setConfirming(false); onConfirm(); }}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:bg-gray-400">
              {resubmit ? 'Yes, resubmit' : 'Yes, submit'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-md border border-gray-300 px-4 py-2 text-sm">Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={disabled} onClick={() => setConfirming(true)}
          className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-400">
          {mutation.isPending ? 'Sending…' : resubmit ? 'Resubmit application' : 'Submit application'}
        </button>
      )}
    </section>
  );
}
