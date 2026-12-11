import { Check, Clock, CircleAlert, File } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button.jsx';
import { DocumentPreview } from '../../../components/ui/DocumentPreview.jsx';
import { Field, Input } from '../../../components/ui/Field.jsx';
import { InfoTip } from '../../../components/ui/InfoTip.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { cx } from '../../../components/ui/styles.js';
import { formatDay } from '../../../lib/format.js';
import { VERIFICATION_LABELS, documentLabel, fieldLabel } from '../../applications/fields.js';
import { docVersionKey, requiredDocuments } from '../caseModel.js';
import { ActionError } from '../components/ActionError.jsx';
import { ValueInput } from '../components/ValueInput.jsx';
import { HELP } from '../help.jsx';

const VERIFICATION_TONES = { PENDING_REVIEW: 'info', VERIFIED_BY_OFFICER: 'success', NEEDS_CORRECTION: 'warning' };
const VERIFICATION_ICONS = { PENDING_REVIEW: Clock, VERIFIED_BY_OFFICER: Check, NEEDS_CORRECTION: CircleAlert };
const RAIL_LABELS = { PENDING_REVIEW: 'Awaiting review', VERIFIED_BY_OFFICER: 'Verified', NEEDS_CORRECTION: 'Needs correction' };

function mediaLabel(mediaType) {
  if (!mediaType) return '';
  if (mediaType === 'application/pdf') return 'PDF';
  return mediaType.replace('image/', '').toUpperCase();
}

function declaredForDocument(declared, document, schemeCode) {
  if (document?.type !== 'MARKSHEET' || !declared) return undefined;
  const percentage = schemeCode === 'NOS' ? declared?.academics?.qualifyingPercent : declared?.academics?.pgPercent;
  return percentage == null ? undefined : { percentage };
}

export function DocumentsTab({ ctx }) {
  const { review, goToTab } = ctx;
  const [params] = useSearchParams();
  const current = review.documents.filter((doc) => doc.isCurrent);
  const required = requiredDocuments(review);
  const verifiedCount = required.filter((doc) => doc.done).length;
  const needsValues = new Set(required.filter((doc) => doc.verified && !doc.valuesOk).map((doc) => doc.document.id));
  const missing = required.filter((doc) => !doc.document);
  const wanted = params.get('doc');
  const docHref = (docId) => {
    const next = new URLSearchParams(params);
    next.set('tab', 'documents');
    next.set('doc', docId);
    return `?${next.toString()}`;
  };
  const selected = current.find((doc) => doc.id === wanted)
    ?? current.find((doc) => doc.verificationStatus !== 'VERIFIED_BY_OFFICER')
    ?? current[0];
  if (!current.length) {
    return <p className="rounded-xl border border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-muted">The applicant has not uploaded any documents.</p>;
  }
  const earlier = review.documents.filter((doc) => !doc.isCurrent && doc.id === selected?.id);

  return (
    <div className="grid gap-6 min-[1100px]:grid-cols-[17rem_minmax(0,1fr)] min-[1100px]:items-start">
      <nav aria-label="Documents of this case" className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">Documents</h2>
            <InfoTip label="Documents">{HELP.documents}</InfoTip>
          </div>
          <span className="text-sm text-ink-muted">{verifiedCount} of {required.length} checked</span>
        </div>
        <ul className="divide-y divide-line">
          {current.map((doc) => {
            const Icon = VERIFICATION_ICONS[doc.verificationStatus] ?? Clock;
            const isSelected = doc.id === selected?.id;
            return (
              <li key={doc.id}>
                <Link
                  to={docHref(doc.id)}
                  replace
                  aria-current={isSelected ? 'true' : undefined}
                  className={cx('block space-y-1.5 px-4 py-3 transition-colors hover:bg-surface-muted', isSelected && 'bg-primary-subtle shadow-[inset_3px_0_0_var(--color-primary)] hover:bg-primary-subtle')}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink"><File aria-hidden="true" className="size-4 text-ink-muted" />{documentLabel(doc.type)}</span>
                  <span className="block text-sm text-ink-muted">Version {doc.version}{doc.version > 1 ? ' (new)' : ''}</span>
                  {needsValues.has(doc.id) ? (
                    <Tag tone="warning" icon={<CircleAlert />} className="w-full">Confirm its values</Tag>
                  ) : (
                    <Tag tone={VERIFICATION_TONES[doc.verificationStatus] ?? 'neutral'} icon={<Icon />} className="w-full">
                      {RAIL_LABELS[doc.verificationStatus] ?? doc.verificationStatus}
                    </Tag>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
        {missing.length ? (
          <p className="border-t border-line bg-warning-subtle px-4 py-3 text-sm text-ink">
            Not uploaded yet: {missing.map((doc) => doc.label).join(', ')}.
          </p>
        ) : null}
      </nav>

      <div className="min-w-0 space-y-4">
        {selected ? <DocumentDetail key={`${selected.id}-${selected.version}`} ctx={ctx} document={selected} goToTab={goToTab} /> : null}
        {earlier.length ? (
          <details className="rounded-xl border border-line bg-surface px-5 py-4">
            <summary className="cursor-pointer text-base font-semibold text-ink">Earlier versions ({earlier.length})</summary>
            <ul className="mt-3 divide-y divide-line text-sm">
              {earlier.map((doc) => (
                <li key={`${doc.id}-${doc.version}`} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span className="text-ink">Version {doc.version}{formatDay(doc.uploadedAt) ? ` · uploaded ${formatDay(doc.uploadedAt)}` : ''} · {VERIFICATION_LABELS[doc.verificationStatus] ?? doc.verificationStatus}</span>
                  {typeof ctx.api.openDocument === 'function' ? (
                    <Button variant="tertiary" size="sm" onClick={() => ctx.openDocumentTab(doc)}>
                      Open in new tab<span className="sr-only"> {documentLabel(doc.type)} version {doc.version}</span>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </div>
  );
}

function DocumentDetail({ ctx, document }) {
  const {
    review, api, EvidencePanel, extractions, retryingDocs, triggerExtraction, previews, loadingPreview, previewErrors,
    togglePreview, openDocumentTab, verification, setVerification, verifyDocument, verifyAndConfirm, valuesFor, setDocValue,
    underReview, busy, errorFor, docRefs
  } = ctx;
  const entries = valuesFor(document);
  const verifiedAlready = document.verificationStatus === 'VERIFIED_BY_OFFICER';
  const complete = entries.every(({ value }) => String(value).trim() !== '');
  // One button per reading of the file: verify and confirm together; once verified, only re-save the values.
  const primary = entries.length
    ? (verifiedAlready ? 'Save confirmed values' : 'Verify and confirm values')
    : (verifiedAlready ? null : 'Verify this version');
  const docKey = docVersionKey(document);
  const preview = previews[docKey];
  const docFormat = mediaLabel(document.mediaType);
  const label = `${documentLabel(document.type)} version ${document.version}`;
  const note = verification[document.id]?.note || '';
  const recorded = document.verification;

  const tools = (
    <>
      {typeof api.openDocument === 'function' ? (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-ink">Uploaded file{docFormat ? ` · ${docFormat}` : ''}</span>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" disabled={Boolean(loadingPreview[docKey])} onClick={() => togglePreview(document)}>
                {loadingPreview[docKey] ? 'Loading preview…' : preview ? 'Hide preview' : 'Preview document'}
                <span className="sr-only"> {label}</span>
              </Button>
              <Button variant="tertiary" size="sm" onClick={() => openDocumentTab(document)}>
                Open in new tab<span className="sr-only"> {label}</span>
              </Button>
            </div>
          </div>
          {previewErrors[docKey] ? <ActionError message={previewErrors[docKey]} /> : null}
          {preview ? <DocumentPreview preview={preview} label={label} /> : null}
        </div>
      ) : null}
      {errorFor(`doc:${document.id}`)}
      {recorded?.reason ? (
        <p className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm text-ink">
          <span className="font-medium">Your note:</span> {recorded.reason}
        </p>
      ) : null}
      {underReview ? (
        <fieldset className="space-y-4 border-t border-line pt-4">
          <legend className="float-left mb-1 w-full text-base font-semibold text-ink">
            <span className="flex flex-wrap items-center gap-2">Your verification <InfoTip label="Your verification">{HELP.verification}</InfoTip></span>
          </legend>
          {entries.length ? (
            <div className="clear-left space-y-3 rounded-lg border border-line bg-page p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-ink">Values on this document</h4>
                <InfoTip label="Values on this document">{HELP.documentValues}</InfoTip>
              </div>
              <p className="text-sm text-ink-muted">
                Check each value against the file. They start as the applicant declared them: change any value the file shows differently.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {entries.map(({ field, value }) => (
                  <Field key={field} id={`value-${document.id}-${field}`} label={fieldLabel(field)}>
                    <ValueInput field={field} value={value} onChange={(next) => setDocValue(document, field, next)} />
                  </Field>
                ))}
              </div>
            </div>
          ) : null}
          <div className={cx('max-w-prose', !entries.length && 'clear-left')}>
            <Field
              id={`verify-${document.id}-note`}
              label="Note"
              optional
              help={HELP.verificationNote}
              hint="Needed only if you flag the document for correction."
            >
              <Input value={note} onChange={(event) => setVerification({ ...verification, [document.id]: { note: event.target.value } })} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            {primary ? (
              <Button disabled={busy || !complete} onClick={() => verifyAndConfirm(document)}>
                <Check aria-hidden="true" />{primary}
              </Button>
            ) : <p className="inline-flex items-center gap-2 text-sm font-medium text-success-ink"><Check aria-hidden="true" className="size-4" />You verified this version.</p>}
            <Button variant="secondary" disabled={busy || !note.trim()} onClick={() => verifyDocument(document, 'NEEDS_CORRECTION')}>
              Flag for correction
            </Button>
          </div>
          {entries.length && !complete ? <p className="text-sm text-ink-muted">Enter every value shown on the document to continue.</p> : null}
          <p className="text-sm text-ink-muted">
            This applies to version {document.version} only. If the applicant uploads a newer version, you check it again.
          </p>
        </fieldset>
      ) : (
        <p className="border-t border-line pt-4 text-sm text-ink-muted">Documents can be verified while the case is under review.</p>
      )}
    </>
  );

  return (
    <article ref={(el) => { if (el) docRefs.current[document.id] = el; }} className="scroll-mt-4">
      {EvidencePanel ? (
        <EvidencePanel
          document={document}
          extraction={extractions[document.id] ?? document.extraction ?? null}
          declared={declaredForDocument(review.declared, document, review.schemeCode)}
          onRetry={api.extract ? () => triggerExtraction(document) : undefined}
          retrying={Boolean(retryingDocs[document.id])}
        >
          {tools}
        </EvidencePanel>
      ) : (
        <section aria-label={label} className="rounded-xl border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <h2 className="text-xl font-semibold text-ink">
              {documentLabel(document.type)}
              <span className="font-normal text-ink-muted"> · version {document.version} (current)</span>
            </h2>
            <Tag tone={VERIFICATION_TONES[document.verificationStatus] ?? 'neutral'}>
              {VERIFICATION_LABELS[document.verificationStatus] ?? document.verificationStatus}
            </Tag>
          </div>
          <div className="space-y-4 px-5 py-4">
            <pre className="overflow-x-auto rounded-lg bg-surface-muted p-3 font-mono text-sm text-ink">{JSON.stringify(document.extraction || {}, null, 2)}</pre>
            {tools}
          </div>
        </section>
      )}
    </article>
  );
}
