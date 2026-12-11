import { Clock, CircleAlert, Check } from 'lucide-react';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Field, Select, Textarea } from '../../../components/ui/Field.jsx';
import { InfoTip } from '../../../components/ui/InfoTip.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { documentLabel, fieldLabel } from '../../applications/fields.js';
import { HELP } from '../help.jsx';

const TONES = { OPEN: 'warning', RESPONDED: 'info', RESOLVED: 'success' };
const ICONS = { OPEN: CircleAlert, RESPONDED: Clock, RESOLVED: Check };
const LABELS = { OPEN: 'Waiting for the applicant', RESPONDED: 'Applicant replied', RESOLVED: 'Resolved' };
const withCurrent = (allowed, current) => [...new Set([...(allowed || []), ...(current ? [current] : [])])];

function targetLabel(target = {}, review) {
  const parts = [];
  if (target.documentId) {
    const document = review.documents.find((item) => item.id === target.documentId);
    parts.push(document ? documentLabel(document.type) : 'A document');
  }
  if (target.field) parts.push(fieldLabel(target.field));
  return parts.join(' · ') || 'This application';
}

export function CorrectionsTab({ ctx }) {
  const { review, underReview, busy, errorFor, setResolving } = ctx;
  return (
    <div className="grid gap-6 min-[1100px]:grid-cols-2 min-[1100px]:items-start">
      <section aria-labelledby="corrections-title" className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 id="corrections-title" className="text-xl font-semibold text-ink">Corrections on this case</h2>
            <InfoTip label="Corrections on this case">{HELP.corrections}</InfoTip>
          </div>
          {review.deficiencies.some((item) => item.status === 'RESPONDED')
            ? <span className="text-sm text-ink-muted">{review.deficiencies.filter((item) => item.status === 'RESPONDED').length} to check</span> : null}
        </div>
        {review.deficiencies.length ? (
          <ul className="divide-y divide-line">
            {review.deficiencies.map((item) => {
              const Icon = ICONS[item.status] ?? Clock;
              return (
                <li key={item.id} className="space-y-3 px-5 py-4 text-sm">
                  <Tag tone={TONES[item.status] ?? 'neutral'} icon={<Icon />}>{LABELS[item.status] ?? item.status}</Tag>
                  <p className="text-base font-semibold text-ink">{targetLabel(item.target, review)}</p>
                  <p className="text-ink">{item.reason}</p>
                  {item.expectedAction ? <p className="text-ink-muted"><span className="font-medium text-ink">You asked:</span> {item.expectedAction}</p> : null}
                  {item.response?.note || item.response?.documentVersion ? (
                    <p className="rounded-lg bg-surface-muted px-3 py-2 text-ink">
                      <span className="font-semibold">Applicant’s reply:</span>{' '}
                      {item.response.note}{item.response.note && item.response.documentVersion ? ' ' : ''}{item.response.documentVersion ? `Uploaded version ${item.response.documentVersion}.` : ''}
                    </p>
                  ) : null}
                  {item.resolutionNote ? <p className="text-ink-muted"><span className="font-medium text-ink">Your resolution note:</span> {item.resolutionNote}</p> : null}
                  {item.status === 'RESPONDED' && underReview ? (
                    <div className="space-y-1">
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => setResolving({ id: item.id, note: '' })}>Resolve after re-review</Button>
                      <p className="text-ink-muted">Check the reply and any new document first. You add a note when you resolve.</p>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="px-5 py-6 text-sm text-ink-muted">No corrections have been requested on this case.</p>}
        <div className="px-5 pb-4">{errorFor('resolve')}</div>
      </section>

      {underReview ? <RequestForm ctx={ctx} /> : (
        <section aria-labelledby="request-title" className="rounded-xl border border-line bg-surface px-5 py-4">
          <h2 id="request-title" className="text-xl font-semibold text-ink">Ask the applicant for a correction</h2>
          <p className="mt-2 text-sm text-ink-muted">You can ask for a correction while the case is under review.</p>
        </section>
      )}
    </div>
  );
}

function RequestForm({ ctx }) {
  const { review, correction, setCorrection, sendCorrection, busy, errorFor } = ctx;
  const currentDocuments = review.documents.filter((item) => item.isCurrent);
  const document = currentDocuments.find((item) => item.id === correction.documentId);
  const target = [document ? documentLabel(document.type) : '', correction.field ? fieldLabel(correction.field) : ''].filter(Boolean).join(' · ');
  const reason = correction.reason.trim();
  const action = correction.expectedAction.trim();
  const ready = (correction.field || correction.documentId) && reason;
  return (
    <section aria-labelledby="request-title" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="request-title" className="text-xl font-semibold text-ink">Ask the applicant for a correction</h2>
          <InfoTip label="Ask the applicant for a correction">{HELP.correctionProcess}</InfoTip>
        </div>
        <p className="mt-1 text-sm text-ink-muted">Name what needs fixing, say what is wrong and what the applicant should do.</p>
      </div>
      <div className="space-y-4 px-5 py-4">
        {correction.aiProvenance ? <Alert tone="info">AI draft loaded. Read it and edit it before you send. It never sends itself.</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="correction-field" label="Detail that needs fixing" help={HELP.correctionField}>
            <Select value={correction.field} onChange={(event) => setCorrection({ ...correction, field: event.target.value })}>
              <option value="">None</option>
              {withCurrent(review.allowedFieldTargets, correction.field).map((field) => <option key={field} value={field}>{fieldLabel(field)}</option>)}
            </Select>
          </Field>
          <Field id="correction-document" label="Document that needs fixing" help={HELP.correctionDocument}>
            <Select value={correction.documentId} onChange={(event) => {
              const picked = currentDocuments.find((item) => item.id === event.target.value);
              setCorrection({ ...correction, documentId: event.target.value, documentVersion: picked?.version });
            }}>
              <option value="">None</option>
              {currentDocuments.map((item) => <option key={item.id} value={item.id}>{documentLabel(item.type)} (version {item.version})</option>)}
            </Select>
          </Field>
        </div>
        <Field id="correction-reason" label="What is wrong" help={HELP.correctionReason}>
          <Textarea value={correction.reason} onChange={(event) => setCorrection({ ...correction, reason: event.target.value })} />
        </Field>
        <Field id="correction-action" label="What the applicant should do" optional help={HELP.correctionAction} hint="Applicants respond faster when they know the next step.">
          <Textarea rows={2} value={correction.expectedAction} onChange={(event) => setCorrection({ ...correction, expectedAction: event.target.value })} />
        </Field>
        {ready ? (
          <div className="space-y-2 rounded-lg border border-dashed border-line-strong bg-page px-4 py-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">What the applicant will see</p>
            <Tag tone="warning" icon={<CircleAlert />}>Correction requested</Tag>
            <p className="text-ink">{target ? <span className="font-semibold">{target}: </span> : null}{reason}</p>
            {action ? <p className="text-ink-muted">Next step: {action}</p> : null}
          </div>
        ) : null}
        {errorFor('correction')}
      </div>
      <div className="space-y-2 border-t border-line px-5 py-4">
        <Button disabled={busy || !ready} onClick={sendCorrection}>Send correction</Button>
        {!ready ? <p className="text-sm text-ink-muted">Choose a detail or a document, and say what is wrong.</p>
          : <p className="text-sm text-ink-muted">Sending moves the case to “Correction needed”. The applicant can then change only what you list here.</p>}
      </div>
    </section>
  );
}
