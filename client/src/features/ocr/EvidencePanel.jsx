import { useId } from 'react';
import { FlagPill, StatusPill } from '../ai/components/StatusPill.jsx';
import { documentTypeLabel, fieldLabel, formatDateTime, formatValue } from '../ai/labels.js';

const VERIFICATION = {
  PENDING_REVIEW: { tone: 'neutral', icon: '○', text: 'Awaiting officer review' },
  VERIFIED_BY_OFFICER: { tone: 'success', icon: '✓', text: 'Verified by officer' },
  NEEDS_CORRECTION: { tone: 'danger', icon: '!', text: 'Correction requested' }
};

/**
 * Shows one document version beside the values OCR read from it.
 * Presentation only: it never runs OCR, changes verification, or edits values.
 *
 * @param {object}   props
 * @param {object}   props.document   { id, type, version, isCurrent, verificationStatus }
 * @param {object|null} props.extraction  extraction DTO (M6 proposal, see README) or null
 * @param {Function} [props.onRetry]  parent action to start/retry extraction; omit if not allowed
 * @param {boolean}  [props.retrying] true while the parent's request is in flight
 */
export function EvidencePanel({ document, extraction, onRetry, retrying = false }) {
  const headingId = useId();
  if (!document) return null;

  const verification = VERIFICATION[document.verificationStatus] ?? { tone: 'neutral', icon: '?', text: document.verificationStatus };
  // An extraction for another version must never be shown as evidence for this one.
  const belongsToOtherVersion = extraction && extraction.documentVersion !== document.version;
  const current = belongsToOtherVersion ? null : extraction;

  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Document evidence</p>
          <h3 id={headingId} className="text-base font-semibold text-slate-900">
            {documentTypeLabel(document.type)}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Version {document.version}
            {document.isCurrent === false ? ' · superseded by a newer upload' : ' · current version'}
            {' · '}ID {document.id}
          </p>
        </div>
        <StatusPill tone={verification.tone} icon={verification.icon}>{verification.text}</StatusPill>
      </header>

      <div className="space-y-3 px-4 py-4">
        {belongsToOtherVersion ? (
          <p role="note" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            The available extraction was made from version {extraction.documentVersion}, not version {document.version}. It is not shown here.
          </p>
        ) : null}
        <ExtractionBody extraction={current} onRetry={onRetry} retrying={retrying} />
      </div>

      <footer className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        OCR shows what text was read, not whether the document is authentic. Check the values against the document itself before verifying.
      </footer>
    </section>
  );
}

function ExtractionBody({ extraction, onRetry, retrying }) {
  if (!extraction || extraction.status === 'NOT_STARTED') {
    return (
      <StateMessage title="No text extraction yet" tone="neutral">
        Review the document manually, or extract fields from a supported image.
        <RetryButton onRetry={onRetry} retrying={retrying} label="Extract fields" />
      </StateMessage>
    );
  }

  if (extraction.status === 'PROCESSING') {
    return (
      <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-3 text-sm text-sky-900">
        <span aria-hidden="true" className="h-3 w-3 animate-pulse rounded-full bg-sky-500" />
        Reading the document. Values will appear when extraction completes; manual review is available meanwhile.
      </div>
    );
  }

  if (extraction.status === 'FAILED') {
    return (
      <StateMessage title="Text could not be read" tone="danger" role="alert">
        {extraction.error?.message ?? 'Extraction failed.'} No values were extracted. Review the document manually.
        {extraction.error?.retryable === false ? null : <RetryButton onRetry={onRetry} retrying={retrying} label="Try extraction again" />}
      </StateMessage>
    );
  }

  return <CompletedExtraction extraction={extraction} />;
}

function CompletedExtraction({ extraction }) {
  const fields = extraction.fields ?? [];
  return (
    <div className="space-y-3">
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <div><dt className="inline">Extraction </dt><dd className="inline font-medium text-slate-800">v{extraction.extractionVersion}</dd></div>
        <div><dt className="inline">Read by </dt><dd className="inline font-medium text-slate-800">{extraction.engine}</dd></div>
        {extraction.completedAt ? (
          <div><dt className="inline">Completed </dt><dd className="inline font-medium text-slate-800">{formatDateTime(extraction.completedAt)}</dd></div>
        ) : null}
      </dl>

      {extraction.isSyntheticFallback ? (
        <p role="note" className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
          <span className="font-semibold">Synthetic fallback.</span> Preprocessed demo evidence, not a live OCR run.
        </p>
      ) : null}

      {fields.length === 0 ? (
        <p className="text-sm text-slate-700">No fields were recognised in this document. Review it manually.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <caption className="sr-only">Declared values compared with values read from the document</caption>
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-200">
                <th scope="col" className="py-2 pr-3 font-medium">Field</th>
                <th scope="col" className="py-2 pr-3 font-medium">Declared</th>
                <th scope="col" className="py-2 pr-3 font-medium">Read from document</th>
                <th scope="col" className="py-2 pr-3 font-medium">Confidence</th>
                <th scope="col" className="py-2 font-medium">Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fields.map((field) => <FieldRow key={`${field.field}-${field.targetField}`} field={field} />)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FieldRow({ field }) {
  const notFound = field.extractedValue === null || field.extractedValue === undefined;
  return (
    <tr className="align-top">
      <th scope="row" className="py-2.5 pr-3 font-medium text-slate-800">{fieldLabel(field.targetField ?? field.field)}</th>
      <td className="py-2.5 pr-3 tabular-nums text-slate-900">{formatValue(field.declaredValue)}</td>
      <td className="py-2.5 pr-3 tabular-nums text-slate-900">
        {notFound ? <StatusPill tone="warning" icon="?">Not found — check manually</StatusPill> : formatValue(field.extractedValue)}
      </td>
      <td className="py-2.5 pr-3 tabular-nums text-slate-700">
        {typeof field.confidence === 'number' ? `${field.confidence}%` : 'Unknown'}
      </td>
      <td className="py-2.5">
        {field.flags?.length ? (
          <span className="flex flex-wrap gap-1">{field.flags.map((flag) => <FlagPill key={flag} flag={flag} />)}</span>
        ) : (
          <span className="text-xs text-slate-500">None</span>
        )}
      </td>
    </tr>
  );
}

const MESSAGE_TONES = {
  neutral: 'border-slate-200 bg-slate-50 text-slate-800',
  danger: 'border-rose-200 bg-rose-50 text-rose-900'
};

function StateMessage({ title, tone, role, children }) {
  return (
    <div role={role} className={`rounded-md border px-3 py-3 text-sm ${MESSAGE_TONES[tone]}`}>
      <p className="font-semibold">{title}</p>
      <div className="mt-1 space-y-2">{children}</div>
    </div>
  );
}

function RetryButton({ onRetry, retrying, label }) {
  if (!onRetry) return null;
  return (
    <div>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {retrying ? 'Starting…' : label}
      </button>
    </div>
  );
}
