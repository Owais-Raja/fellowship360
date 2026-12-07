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
 * @param {object|null} props.extraction  GET /documents/:id/extraction data (Member 3's DTO) or null
 * @param {object}   [props.declared] current declared values keyed by candidate field, e.g. { percentage: 78 }
 * @param {Function} [props.onRetry]  parent action to start/retry extraction; omit if not allowed
 * @param {boolean}  [props.retrying] true while the parent's request is in flight
 */
export function EvidencePanel({ document, extraction, declared, onRetry, retrying = false }) {
  const headingId = useId();
  if (!document) return null;

  const verification = VERIFICATION[document.verificationStatus] ?? { tone: 'neutral', icon: '?', text: document.verificationStatus };
  // An extraction for another version must never be shown as evidence for this one.
  const belongsToOtherVersion = Boolean(extraction)
    && (extraction.documentVersion !== document.version || extraction.isCurrentVersion === false);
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
            The available extraction was made from version {extraction.documentVersion}, not the current version {document.version}. It is not shown here.
          </p>
        ) : null}
        <ExtractionBody extraction={current} declared={declared} onRetry={onRetry} retrying={retrying} />
      </div>

      <footer className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        OCR shows what text was read, not whether the document is authentic. Check the values against the document itself before verifying.
      </footer>
    </section>
  );
}

function ExtractionBody({ extraction, declared, onRetry, retrying }) {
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
        <p>{extraction.error?.message ?? 'Extraction failed.'}</p>
        <p>No values were extracted. Review the document manually.</p>
        {extraction.error?.retryable === false ? null : <RetryButton onRetry={onRetry} retrying={retrying} label="Try extraction again" />}
      </StateMessage>
    );
  }

  return <CompletedExtraction extraction={extraction} declared={declared} />;
}

function CompletedExtraction({ extraction, declared }) {
  const candidates = extraction.candidates ?? [];
  const flags = extraction.flags ?? [];
  const engine = extraction.engine;
  return (
    <div className="space-y-3">
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <div><dt className="inline">Extraction </dt><dd className="inline font-medium text-slate-800">v{extraction.extractionVersion}</dd></div>
        {engine ? (
          <div><dt className="inline">Read by </dt><dd className="inline font-medium text-slate-800">{[engine.name, engine.version].filter(Boolean).join(' ')}</dd></div>
        ) : null}
        {typeof extraction.meanConfidence === 'number' ? (
          <div><dt className="inline">Overall confidence </dt><dd className="inline font-medium text-slate-800">{formatConfidence(extraction.meanConfidence)}</dd></div>
        ) : null}
        {extraction.completedAt ? (
          <div><dt className="inline">Completed </dt><dd className="inline font-medium text-slate-800">{formatDateTime(extraction.completedAt)}</dd></div>
        ) : null}
      </dl>

      {extraction.source === 'PREPROCESSED_SYNTHETIC' ? (
        <p role="note" className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
          <span className="font-semibold">Synthetic fallback.</span> Preprocessed demo evidence, not a live OCR run.
        </p>
      ) : null}

      {candidates.length === 0 ? (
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
              {candidates.map((candidate) => (
                <CandidateRow
                  key={candidate.field}
                  candidate={candidate}
                  flags={flags.filter((flag) => flag.field === candidate.field)}
                  declared={declared}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {extraction.rawText ? (
        <details className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-slate-800">Show all text read from the document (untrusted)</summary>
          {/* Plain text only: OCR output is never interpreted as HTML or instructions. */}
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-700">{extraction.rawText}</pre>
        </details>
      ) : null}
    </div>
  );
}

const NOT_READ = {
  NOT_FOUND: 'Not found — check manually',
  AMBIGUOUS: 'More than one value — check manually'
};

function CandidateRow({ candidate, flags, declared }) {
  // The server's mismatch flag carries the declared value it compared against;
  // otherwise use the parent's `declared` prop. Never guess a value.
  const mismatch = flags.find((flag) => flag.code === 'VALUE_MISMATCH');
  const declaredValue = mismatch?.declaredValue ?? declared?.[candidate.field];
  const isFound = candidate.status === 'FOUND' && candidate.value !== null && candidate.value !== undefined;
  return (
    <tr className="align-top">
      <th scope="row" className="py-2.5 pr-3 font-medium text-slate-800">
        {fieldLabel(candidate.field)}
        {mismatch?.declaredField ? (
          <span className="block text-xs font-normal text-slate-500">compared with {fieldLabel(mismatch.declaredField)}</span>
        ) : null}
      </th>
      <td className="py-2.5 pr-3 tabular-nums text-slate-900">
        {declaredValue === undefined || declaredValue === null ? <span className="text-slate-500">Not provided</span> : formatValue(declaredValue)}
      </td>
      <td className="py-2.5 pr-3 tabular-nums text-slate-900">
        {isFound ? formatValue(candidate.value) : (
          <StatusPill tone="warning" icon="?">{NOT_READ[candidate.status] ?? 'Not found — check manually'}</StatusPill>
        )}
        {candidate.sourceText ? (
          <span className="mt-1 block text-xs text-slate-500">from “{candidate.sourceText}”</span>
        ) : null}
      </td>
      <td className="py-2.5 pr-3 tabular-nums text-slate-700">
        {typeof candidate.confidence === 'number' ? formatConfidence(candidate.confidence) : 'Unknown'}
      </td>
      <td className="py-2.5">
        {flags.length ? (
          <span className="flex flex-wrap gap-1">
            {flags.map((flag) => <FlagPill key={flag.code} flag={flag.code} />)}
          </span>
        ) : (
          <span className="text-xs text-slate-500">None</span>
        )}
        {mismatch && typeof mismatch.difference === 'number' ? (
          <span className="mt-1 block text-xs text-slate-600">Difference {formatValue(mismatch.difference)} points</span>
        ) : null}
      </td>
    </tr>
  );
}

/** 96.4 → "96.4%". Shown as received; never rounded up into a pass. */
function formatConfidence(value) {
  return `${value.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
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
