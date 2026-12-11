import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Dialog } from '../../../components/ui/Dialog.jsx';
import { formatDateTime } from '../fields.js';

// What happens depends on how far the review has gone, and the applicant is told before they choose.
const DELETE_NOW = {
  DRAFT: {
    open: 'Delete draft',
    title: 'Delete this draft?',
    text: 'The draft is deleted now, with the details and documents you saved. This cannot be undone.',
    confirm: 'Delete draft'
  },
  SUBMITTED: {
    open: 'Delete application',
    title: 'Delete this application?',
    text: 'No officer has started on it yet, so it is deleted right away, with your details and documents. This cannot be undone.',
    confirm: 'Delete application'
  }
};
const ASK_OFFICER = {
  open: 'Ask to delete',
  title: 'Ask to delete this application?',
  text: 'An officer has already started on it. We will tell the officer that you do not want to take part any more. It is deleted only when the officer agrees. Until then it stays as it is.',
  confirm: 'Send request'
};
const ASK_STATUSES = ['UNDER_REVIEW', 'NEEDS_CORRECTION', 'RESUBMITTED'];

/**
 * "Delete application" for the applicant. Draft or not yet opened: deleted at once. With an officer: a request that
 * the officer answers. Approved or rejected: not offered, and an approved one says why.
 */
export function DeleteApplication({ application, mutation, onDeleted }) {
  const [open, setOpen] = useState(false);
  const { status } = application;
  const copy = DELETE_NOW[status] ?? (ASK_STATUSES.includes(status) ? ASK_OFFICER : null);

  if (application.deletionRequested) {
    return (
      <Alert tone="info" role="status" title="You asked to delete this application" data-testid="deletion-requested">
        <p>
          The officer was told{application.deletionRequestedAt ? ` on ${formatDateTime(application.deletionRequestedAt)}` : ''}. The application is deleted
          only when the officer agrees. Until then it stays as it is.
        </p>
      </Alert>
    );
  }
  if (status === 'APPROVED') {
    return <p className="text-sm text-ink-muted">An approved application cannot be deleted.</p>;
  }
  if (!copy) return null;

  const close = () => { setOpen(false); mutation.reset(); };
  const confirm = () => mutation.mutate({ expectedRevision: application.revision }, {
    onSuccess: (result) => {
      setOpen(false);
      if (result.outcome === 'DELETED') onDeleted();
    }
  });
  const stale = mutation.error?.status === 409;

  return (
    <section aria-labelledby="delete-heading" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4">
      <div className="min-w-0 space-y-0.5">
        <h2 id="delete-heading" className="text-base font-semibold text-ink">Do not want to apply any more?</h2>
        <p className="text-sm text-ink-muted">{status === 'DRAFT' || status === 'SUBMITTED' ? 'You can delete this application.' : 'You can ask the officer to delete this application.'}</p>
      </div>
      <Button variant="secondary" onClick={() => setOpen(true)}><Trash2 aria-hidden="true" />{copy.open}</Button>
      <Dialog
        open={open}
        onClose={close}
        title={copy.title}
        description={copy.text}
        actions={(
          <>
            <Button variant="secondary" onClick={close} disabled={mutation.isPending}>Keep it</Button>
            <Button variant="danger" onClick={confirm} disabled={mutation.isPending}>{mutation.isPending ? 'Please wait…' : copy.confirm}</Button>
          </>
        )}
      >
        {mutation.error ? (
          <Alert tone="error">
            {stale ? 'This application changed since you opened it. Close this box, reload the page and try again.' : `It could not be done: ${mutation.error.message}`}
          </Alert>
        ) : null}
      </Dialog>
    </section>
  );
}
