import { Check, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Field, Textarea } from '../../../components/ui/Field.jsx';
import { InfoTip } from '../../../components/ui/InfoTip.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { formatDateTime } from '../../../lib/format.js';
import { ReadinessList } from '../components/ReadinessList.jsx';
import { HELP } from '../help.jsx';

export function DecisionTab({ ctx }) {
  const { review, check, tabHref, underReview } = ctx;
  const recorded = [...(review.review?.decisions ?? [])].pop();
  return (
    <div className="grid gap-6 min-[1100px]:grid-cols-2 min-[1100px]:items-start">
      {underReview ? (
        <div className="overflow-hidden rounded-xl border border-line bg-surface px-5 pt-4">
          <ReadinessList readiness={check} hrefFor={tabHref} heading="Before you decide" plain />
        </div>
      ) : null}
      {underReview ? <DecisionForm ctx={ctx} /> : <DecisionRecord ctx={ctx} recorded={recorded} />}
    </div>
  );
}

function DecisionForm({ ctx }) {
  const { check, decisionReason, setDecisionReason, setDeciding, busy, errorFor } = ctx;
  const hasReason = Boolean(decisionReason.trim());
  return (
    <section aria-labelledby="decision-title" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="decision-title" className="text-xl font-semibold text-ink">Your review decision</h2>
          <InfoTip label="Your review decision">{HELP.decision}</InfoTip>
        </div>
        <p className="mt-1 text-sm text-ink-muted">Your reason is recorded with the decision. Approval is not a scholarship award.</p>
      </div>
      <div className="space-y-4 px-5 py-4">
        <Field
          id="decision-reason"
          label="Reason for your decision"
          help={HELP.decisionReason}
          hint="Optional when you approve (kept in the record only). Required when you reject: the applicant sees this reason."
        >
          <Textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} placeholder="For example: all documents verified and every rule met" />
        </Field>
        {errorFor('decision')}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !check.ready} onClick={() => setDeciding('APPROVED')}>
            <Check aria-hidden="true" />Approve
          </Button>
          <Button variant="danger" disabled={busy || !hasReason} onClick={() => setDeciding('REJECTED')}>
            <X aria-hidden="true" />Reject with a reason
          </Button>
        </div>
        <p className="text-sm text-ink-muted" aria-live="polite">
          {check.ready
            ? 'Every step is done. You can approve, or reject with a reason.'
            : `Approve is switched off until ${check.remaining === 1 ? 'the last step in the checklist is' : `the ${check.remaining} remaining steps in the checklist are`} done. You can reject with a reason at any time.`}
        </p>
      </div>
    </section>
  );
}

function DecisionRecord({ ctx, recorded }) {
  const { review, ref, notice } = ctx;
  const decided = review.status === 'APPROVED' || review.status === 'REJECTED';
  if (!decided) {
    return (
      <section aria-labelledby="decision-title" className="rounded-xl border border-line bg-surface px-5 py-4">
        <h2 id="decision-title" className="text-xl font-semibold text-ink">Your review decision</h2>
        <p className="mt-2 text-sm text-ink-muted">
          {review.status === 'NEEDS_CORRECTION'
            ? 'This case is waiting for the applicant. You can decide after they reply and you start the review again.'
            : 'You can decide once the review has started. Start the review from the top of this page.'}
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="decision-title" className="space-y-3 rounded-xl border border-line bg-surface px-5 py-4">
      <h2 id="decision-title" className="text-xl font-semibold text-ink">Decision recorded</h2>
      <Tag tone={review.status === 'APPROVED' ? 'success' : 'error'} icon={review.status === 'APPROVED' ? <Check /> : <X />}>
        {review.status === 'APPROVED' ? 'Scrutiny approved' : 'Rejected'}
      </Tag>
      {recorded ? (
        <p className="text-sm text-ink-muted">
          {formatDateTime(recorded.at)}
        </p>
      ) : null}
      <p className="text-sm text-ink">
        <span className="font-medium">Reason:</span> {recorded?.reason || 'No reason was entered.'}
      </p>
      {review.status === 'APPROVED' && !notice ? (
        <p className="text-sm"><Link to="/officer/merit" className="font-medium text-primary underline underline-offset-4">View merit rankings</Link></p>
      ) : null}
      {!notice ? <Alert tone="info" compact>Approval is not a scholarship award.</Alert> : null}
      <span className="sr-only">{ref}</span>
    </section>
  );
}
