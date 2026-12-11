import { useId } from 'react';
import { motion } from 'framer-motion';
import { Button } from '../../components/ui/Button.jsx';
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
 * @param {React.ReactNode} [props.children] optional parent content (e.g. the officer's verification form), shown under the evidence
 */
export function EvidencePanel({ document, extraction, declared, onRetry, retrying = false, children }) {
  const headingId = useId();
  if (!document) return null;

  const verification = VERIFICATION[document.verificationStatus] ?? { tone: 'neutral', icon: '?', text: document.verificationStatus };
  // An extraction for another version must never be shown as evidence for this one.
  const belongsToOtherVersion = Boolean(extraction)
    && (extraction.documentVersion !== document.version || extraction.isCurrentVersion === false);
  const current = belongsToOtherVersion ? null : extraction;

  return (
    <section aria-labelledby={headingId} className="overflow-hidden rounded-xl border border-line bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1 basis-48">
          <h3 id={headingId} className="text-xl font-semibold text-ink">
            {documentTypeLabel(document.type)}
          </h3>
          <p className="text-sm text-ink-muted">
            Version {document.version}
            {document.isCurrent === false ? ' · superseded by a newer upload' : ' · current version'}
            {' · '}ID <span className="break-all font-mono">{document.id}</span>
          </p>
        </div>
        <StatusPill tone={verification.tone} icon={verification.icon}>{verification.text}</StatusPill>
      </header>

      <div className="space-y-4 px-5 py-4">
        {belongsToOtherVersion ? (
          <p role="note" className="rounded-lg border border-warning-line bg-warning-subtle px-3 py-2 text-sm text-ink">
            The available extraction was made from version {extraction.documentVersion}, not the current version {document.version}. It is not shown here.
          </p>
        ) : null}
        <ExtractionBody extraction={current} declared={declared} onRetry={onRetry} retrying={retrying} />
        {children}
      </div>

      <footer className="border-t border-line bg-surface-muted px-5 py-2.5 text-sm text-ink-muted">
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
      <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-lg border border-info-line bg-info-subtle px-3 py-3 text-sm text-ink">
        <span aria-hidden="true" className="size-3 rounded-full bg-info" />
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
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
        <div><dt className="inline">Extraction </dt><dd className="inline font-medium text-ink">v{extraction.extractionVersion}</dd></div>
        {engine ? (
          <div><dt className="inline">Read by </dt><dd className="inline font-medium text-ink">{[engine.name, engine.version].filter(Boolean).join(' ')}</dd></div>
        ) : null}
        {typeof extraction.meanConfidence === 'number' ? (
          <div><dt className="inline">Overall confidence </dt><dd className="inline font-medium text-ink">{formatConfidence(extraction.meanConfidence)}</dd></div>
        ) : null}
        {extraction.completedAt ? (
          <div><dt className="inline">Completed </dt><dd className="inline font-medium text-ink">{formatDateTime(extraction.completedAt)}</dd></div>
        ) : null}
      </dl>

      {extraction.source === 'PREPROCESSED_SYNTHETIC' ? (
        <p role="note" className="rounded-lg border border-neutral-line bg-neutral-subtle px-3 py-2 text-sm text-ink">
          <span className="font-semibold">Synthetic fallback.</span> Preprocessed demo evidence, not a live OCR run.
        </p>
      ) : null}

      {candidates.length === 0 ? (
        <p className="text-sm text-ink">No fields were recognised in this document. Review it manually.</p>
      ) : (
        <div
          role="region"
          aria-label="Declared values compared with values read from the document"
          tabIndex={0}
          className="overflow-x-auto rounded-lg border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <table className="w-full min-w-[32rem] text-left text-sm text-ink">
            <caption className="sr-only">Declared values compared with values read from the document</caption>
            <thead className="bg-surface-muted text-ink-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-3 py-2 font-medium">Field</th>
                <th scope="col" className="px-3 py-2 font-medium">Declared</th>
                <th scope="col" className="px-3 py-2 font-medium">Read from document</th>
                <th scope="col" className="px-3 py-2 font-medium">Confidence</th>
                <th scope="col" className="px-3 py-2 font-medium">Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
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
        <details className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-ink">Show all text read from the document (untrusted)</summary>
          {/* Plain text only: OCR output is never interpreted as HTML or instructions. */}
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-sm text-ink">{extraction.rawText}</pre>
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
      <th scope="row" className="px-3 py-2.5 font-medium text-ink">
        {fieldLabel(candidate.field)}
        {mismatch?.declaredField ? (
          <span className="block text-sm font-normal text-ink-muted">compared with {fieldLabel(mismatch.declaredField)}</span>
        ) : null}
      </th>
      <td className="px-3 py-2.5 tabular-nums">
        {declaredValue === undefined || declaredValue === null ? <span className="text-ink-muted">Not provided</span> : formatValue(declaredValue)}
      </td>
      <td className="px-3 py-2.5 tabular-nums">
        {isFound ? formatValue(candidate.value) : (
          <StatusPill tone="warning" icon="?">{NOT_READ[candidate.status] ?? 'Not found — check manually'}</StatusPill>
        )}
        {candidate.sourceText ? (
          <span className="mt-1 block text-sm text-ink-muted">from “{candidate.sourceText}”</span>
        ) : null}
      </td>
      <td className="px-3 py-2.5 tabular-nums">
        {typeof candidate.confidence === 'number' ? (
          <>
            {formatConfidence(candidate.confidence)}
            <span aria-hidden="true" className="mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-surface-muted">
              <motion.span
                className="block h-full origin-left rounded-full bg-primary"
                style={{ width: `${Math.round(Math.min(1, Math.max(0, candidate.confidence)) * 100)}%` }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }}
              />
            </span>
          </>
        ) : 'Unknown'}
      </td>
      <td className="px-3 py-2.5">
        {flags.length ? (
          <span className="flex flex-wrap gap-1">
            {flags.map((flag) => <FlagPill key={flag.code} flag={flag.code} />)}
          </span>
        ) : (
          <span className="text-ink-muted">None</span>
        )}
        {mismatch && typeof mismatch.difference === 'number' ? (
          <span className="mt-1 block text-sm text-ink-muted">Difference {formatValue(mismatch.difference)} points</span>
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
  neutral: 'border-neutral-line bg-neutral-subtle text-ink',
  danger: 'border-error-line bg-error-subtle text-ink'
};

function StateMessage({ title, tone, role, children }) {
  return (
    <div role={role} className={`rounded-lg border px-3 py-3 text-sm ${MESSAGE_TONES[tone]}`}>
      <p className="font-semibold">{title}</p>
      <div className="mt-1 space-y-2">{children}</div>
    </div>
  );
}

function RetryButton({ onRetry, retrying, label }) {
  if (!onRetry) return null;
  return (
    <div>
      <Button variant="secondary" size="sm" onClick={onRetry} disabled={retrying}>
        {retrying ? 'Starting…' : label}
      </Button>
    </div>
  );
}
