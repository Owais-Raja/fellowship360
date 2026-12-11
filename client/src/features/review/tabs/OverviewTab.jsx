import { Check, CircleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { InfoTip } from '../../../components/ui/InfoTip.jsx';
import { Table, Td, Th } from '../../../components/ui/Table.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { cx, linkStyles } from '../../../components/ui/styles.js';
import { formatDay } from '../../../lib/format.js';
import { deriveAiPanelState } from '../../ai/panelContract.js';
import { documentLabel, fieldLabel, getPath } from '../../applications/fields.js';
import { EligibilityResult } from '../../schemes/components/EligibilityResult.jsx';
import { documentForField, fieldsToConfirm } from '../caseModel.js';
import { ApplicantProfileCard } from '../components/ApplicantProfileCard.jsx';
import { ReadinessList } from '../components/ReadinessList.jsx';
import { HELP } from '../help.jsx';

const ACTIVITY = {
  SUBMITTED: 'Applicant submitted the case',
  RESUBMITTED: 'Applicant resubmitted the case',
  UNDER_REVIEW: 'Review started',
  NEEDS_CORRECTION: 'A correction was requested',
  APPROVED: 'Scrutiny approved',
  REJECTED: 'Application rejected'
};

const show = (value) => (value === undefined || value === null || value === '' ? null : String(value));

export function OverviewTab({ ctx }) {
  const { review, check, tabHref } = ctx;
  return (
    <div className="grid gap-6 min-[1100px]:grid-cols-[minmax(0,1fr)_22rem] min-[1100px]:items-start">
      <div className="min-w-0 space-y-6">
        <EligibilityCard review={review} />
        <ValuesPanel ctx={ctx} />
        <AiSection ctx={ctx} />
      </div>
      <div className="min-w-0 space-y-6">
        <ReadinessList readiness={check} hrefFor={tabHref} />
        <ApplicantProfileCard profile={review.applicantProfile} bank={review.bank} />
        <Activity timeline={review.timeline} />
      </div>
    </div>
  );
}

function EligibilityCard({ review }) {
  const confirmed = review.review?.eligibility ?? null;
  const hasResult = Boolean(review.evaluation?.groups?.length);
  return (
    <section id="eligibility-check" tabIndex={-1} aria-labelledby="eligibility-title" className="scroll-mt-4 space-y-3 focus-visible:outline-none">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="eligibility-title" className="text-xl font-semibold text-ink">Eligibility check</h2>
            <InfoTip label="Eligibility check">{HELP.eligibility}</InfoTip>
          </div>
          <p className="max-w-reading text-sm text-ink-muted">
            Checked by the system against the scheme rules, using what the applicant declared. It is checked again on the values you confirm.
          </p>
        </div>
        {confirmed ? (
          <Tag tone={confirmed === 'PASS' ? 'success' : 'warning'} icon={confirmed === 'PASS' ? <Check /> : <CircleAlert />}>
            On confirmed values: {confirmed === 'PASS' ? 'all rules met' : confirmed === 'FAIL' ? 'a rule is not met' : 'cannot be decided'}
          </Tag>
        ) : null}
      </div>
      {hasResult
        ? <EligibilityResult result={review.evaluation} audience="OFFICER" />
        : <Alert tone="info">The system has not checked eligibility for this case yet. It checks again when you confirm values.</Alert>}
    </section>
  );
}

function ValuesPanel({ ctx }) {
  const { review, tabHref } = ctx;
  const confirmedInputs = review.review?.confirmedInputs ?? [];
  const toConfirm = new Set(fieldsToConfirm(review));
  const fields = [...new Set([...(review.allowedConfirmedInputFields ?? []), ...confirmedInputs.map((item) => item.field)])];

  return (
    <section aria-labelledby="values-title" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="values-title" className="text-xl font-semibold text-ink">Values used for ranking</h2>
          <InfoTip label="Values used for ranking">{HELP.values}</InfoTip>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          These are filled in when you verify each document, in the Documents tab. If a value is wrong, ask the applicant for a correction.
        </p>
      </div>
      <div className="px-5 py-4">
        {fields.length ? (
          <Table caption="Ranking values and their sources" hideCaption>
            <thead><tr><Th>Detail</Th><Th>Applicant declared</Th><Th>Confirmed from the document</Th><Th>Document</Th></tr></thead>
            <tbody>
              {fields.map((field) => {
                const input = confirmedInputs.find((item) => item.field === field);
                const source = input ? review.documents.find((doc) => doc.id === input.sourceDocumentId) : null;
                const supplier = documentForField(review, field);
                const pending = !input || toConfirm.has(field);
                return (
                  <tr key={field}>
                    <Td>{fieldLabel(field)}</Td>
                    <Td>{show(getPath(review.declared ?? {}, field)) ?? <span className="text-ink-muted">Not given</span>}</Td>
                    <Td>
                      {input ? <span className="font-medium">{String(input.value)}</span> : <span className="text-ink-muted">Not confirmed yet</span>}
                      {input && toConfirm.has(field) ? <Tag tone="warning" icon={<CircleAlert />} className="ml-2">Check again</Tag> : null}
                    </Td>
                    <Td>
                      {source && input && !toConfirm.has(field) ? `${documentLabel(source.type)} (version ${input.sourceDocumentVersion})` : null}
                      {pending && supplier ? (
                        <Link to={tabHref('documents', '', supplier.id)} className={linkStyles}>
                          Open {documentLabel(supplier.type)}
                        </Link>
                      ) : null}
                      {pending && !supplier ? <span className="text-ink-muted">Not uploaded</span> : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <p className="text-sm text-ink-muted">This scheme asks for no ranking values.</p>}
      </div>
    </section>
  );
}

function AiSection({ ctx }) {
  const { review, AiAnalysisPanel, analysis, aiRunning, aiError, underReview, runAnalysis, populateDraft, handleOpenTarget } = ctx;
  if (AiAnalysisPanel) {
    const panel = (
      <AiAnalysisPanel
        report={analysis}
        state={deriveAiPanelState({ report: analysis, isRunning: aiRunning, error: aiError })}
        error={aiError}
        audience="OFFICER"
        onRun={underReview ? runAnalysis : undefined}
        onRetry={underReview ? runAnalysis : undefined}
        onUseDraft={populateDraft}
        onOpenTarget={handleOpenTarget}
      />
    );
    // A finished analysis is long: fold it away (open when it has drafts to use) so the case stays short.
    return analysis ? (
      <details id="case-ai" open={Boolean(analysis.correctionDrafts?.length)} className="scroll-mt-4 rounded-xl border border-line bg-surface">
        <summary className="cursor-pointer px-5 py-4 text-lg font-semibold text-ink">
          AI review assistant <span className="text-sm font-normal text-ink-muted">· advisory · {(analysis.findings ?? []).length} findings</span>
        </summary>
        <div className="border-t border-line p-4">{panel}</div>
      </details>
    ) : <section id="case-ai" aria-label="AI review assistant" className="scroll-mt-4">{panel}</section>;
  }
  if (!analysis) return null;
  return (
    <section id="case-ai" aria-label="AI analysis" className="space-y-3 rounded-xl border border-line bg-surface px-5 py-4">
      <h2 className="text-xl font-semibold text-ink">AI analysis (advisory)</h2>
      <p className="text-sm text-ink">{analysis.summary}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink">{(analysis.findings || []).map((item, index) => <li key={index}>{item.message} · Evidence: {(item.evidenceIds || []).join(', ') || 'None cited'}</li>)}</ul>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">{(analysis.limitations || []).map((item, index) => <li key={index}>{item}</li>)}</ul>
      <h3 className="font-semibold text-ink">Draft corrections</h3>
      {(analysis.correctionDrafts || []).map((draft, index) => (
        <div key={index} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
          <div><p className="text-ink">{draft.message}</p><small className="text-ink-muted">Evidence: {(draft.evidenceIds || []).join(', ') || 'None cited'}</small></div>
          <Button variant="secondary" size="sm" disabled={analysis.isStale || !review} onClick={() => populateDraft(draft)}>Use draft</Button>
        </div>
      ))}
    </section>
  );
}

function Activity({ timeline = [] }) {
  const entries = timeline.filter((entry) => ACTIVITY[entry.to]);
  if (!entries.length) return null;
  return (
    <section aria-labelledby="activity-title" className="overflow-hidden rounded-xl border border-line bg-surface">
      <h2 id="activity-title" className="border-b border-line px-5 py-4 text-lg font-semibold text-ink">Activity</h2>
      <ol className="divide-y divide-line px-5">
        {entries.map((entry, index) => (
          <li key={`${entry.at}-${index}`} className={cx('grid grid-cols-[6.5rem_1fr] gap-3 py-3 text-sm')}>
            <time dateTime={String(entry.at)} className="text-ink-muted">{formatDay(entry.at)}</time>
            <span className="text-ink">{ACTIVITY[entry.to]}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
