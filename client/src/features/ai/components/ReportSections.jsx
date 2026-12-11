// The sections of a READY or STALE AI report. Every model-written string is
// rendered as a React text node, so markup in it is shown as text and never run.
// Nothing here builds a URL: navigation goes through the parent's onOpenTarget.
import { Stagger, StaggerItem } from '../../../components/motion/index.js';
import { buttonStyles } from '../../../components/ui/styles.js';
import { FlagPill, OutcomePill, PriorityPill, StatusPill } from './StatusPill.jsx';
import {
  documentTypeLabel, evidenceKindLabel, evidenceSourceLabel, evidenceValue, fieldLabel, formatValue, targetLabel
} from '../labels.js';

function Section({ title, count, children }) {
  return (
    <section className="space-y-3 px-5 py-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
        {title}
        {count !== undefined ? <span className="rounded-full bg-surface-muted px-2 text-sm font-medium text-ink-muted">{count}</span> : null}
      </h4>
      {children}
    </section>
  );
}

export function SummarySection({ summary }) {
  return (
    <Section title="Summary">
      <p className="text-sm leading-6 text-ink">{summary}</p>
    </Section>
  );
}

/** Findings with priority, target link and the evidence each one cites. */
export function FindingsSection({ findings, evidenceById, onOpenTarget }) {
  return (
    <Section title="Findings" count={findings.length}>
      {findings.length === 0 ? (
        <p className="text-sm text-ink-muted">No findings were reported.</p>
      ) : (
        <Stagger as="ul" step={0.06} className="space-y-3">
          {findings.map((finding, index) => (
            <StaggerItem as="li" key={`${finding.code}-${index}`} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <PriorityPill priority={finding.priority} />
                <span className="font-mono text-sm text-ink-muted">{finding.code}</span>
              </div>
              <p className="mt-2 text-sm text-ink">{finding.message}</p>
              <TargetButton target={finding.target} onOpenTarget={onOpenTarget} />
              <CitedEvidence ids={finding.evidenceIds} evidenceById={evidenceById} />
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </Section>
  );
}

function TargetButton({ target, onOpenTarget }) {
  if (!target) return null;
  const label = targetLabel(target);
  if (!onOpenTarget) return <p className="mt-2 text-sm text-ink-muted">Relates to: {label}</p>;
  // Pass a copy of only the validated target keys, never anything else from the model.
  const safeTarget = { ...(target.field ? { field: target.field } : {}), ...(target.documentId ? { documentId: target.documentId } : {}) };
  return (
    <button
      type="button"
      onClick={() => onOpenTarget(safeTarget)}
      className="mt-2 text-sm font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
    >
      Go to {label}
    </button>
  );
}

/** Evidence chips: "Declared in application: 78" next to "Read from document (OCR): 72". */
function CitedEvidence({ ids, evidenceById }) {
  if (!ids?.length) return null;
  return (
    <div className="mt-3">
      <p className="text-sm font-medium text-ink-muted">Evidence cited</p>
      <ul className="mt-1 grid gap-2 sm:grid-cols-2">
        {ids.map((id) => {
          const item = evidenceById.get(id);
          return (
            <li key={id} className="rounded-lg bg-surface-muted px-3 py-2 text-sm ring-1 ring-inset ring-line">
              {item ? (
                <>
                  <p className="text-ink-muted">{evidenceKindLabel(item.kind)}</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                    {item.field ? `${fieldLabel(item.field)}: ` : ''}{formatValue(evidenceValue(item))}
                  </p>
                  {evidenceSourceLabel(item) ? <p className="mt-0.5 text-ink-muted">{evidenceSourceLabel(item)}</p> : null}
                </>
              ) : (
                <p className="text-ink-muted">Reference {id} is not in this report.</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const CHECKLIST_STATUS = {
  PRESENT: { tone: 'success', icon: '✓', text: 'Present' },
  MISSING: { tone: 'danger', icon: '✕', text: 'Missing' }
};

export function ChecklistSection({ checklist }) {
  return (
    <Section title="Document checklist">
      <p className="text-sm text-ink-muted">Calculated by the system, not by AI.</p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {checklist.map((item) => {
          const status = CHECKLIST_STATUS[item.status] ?? { tone: 'neutral', icon: '?', text: item.status };
          return (
            <li key={item.documentType} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="text-ink">{documentTypeLabel(item.documentType)}</span>
              <StatusPill tone={status.tone} icon={status.icon}>{status.text}</StatusPill>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function RuleChecksSection({ ruleChecks }) {
  return (
    <Section title="Eligibility rule outcomes">
      <p className="text-sm text-ink-muted">Deterministic results from the scheme configuration. AI explains them but cannot change them.</p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {ruleChecks.map((check) => (
          <li key={check.checkId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span>
              <span className="text-ink">{check.field ? fieldLabel(check.field) : 'Rule'}</span>
              <span className="ml-2 font-mono text-sm text-ink-muted">{check.checkId}</span>
            </span>
            <OutcomePill outcome={check.outcome} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** All evidence in the report, declared values beside values read from documents. */
export function EvidenceSection({ evidence }) {
  return (
    <Section title="Evidence used" count={evidence.length}>
      <div
        role="region"
        aria-label="Evidence supplied to the analysis"
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <table className="w-full min-w-[30rem] text-left text-sm">
          <caption className="sr-only">Evidence supplied to the analysis</caption>
          <thead className="text-sm text-ink-muted">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-3 font-medium">Source</th>
              <th scope="col" className="py-2 pr-3 font-medium">Field</th>
              <th scope="col" className="py-2 pr-3 font-medium">Value</th>
              <th scope="col" className="py-2 font-medium">Reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {evidence.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="py-2 pr-3 text-ink-muted">{evidenceKindLabel(item.kind)}</td>
                <td className="py-2 pr-3 text-ink">{fieldLabel(item.field)}</td>
                <td className="py-2 pr-3 tabular-nums text-ink">
                  <span>{formatValue(evidenceValue(item))}</span>
                  {item.flags?.length ? <span className="mt-1 flex flex-wrap gap-1">{item.flags.map((f) => <FlagPill key={f} flag={f} />)}</span> : null}
                  {item.rawText ? (
                    <blockquote className="mt-1 border-l-2 border-warning-line pl-2 text-sm text-ink-muted">
                      <span className="font-medium text-warning-ink">Text read from document (untrusted): </span>
                      {item.rawText}
                    </blockquote>
                  ) : null}
                </td>
                <td className="py-2 text-sm text-ink-muted">
                  <span className="font-mono">{item.id}</span>
                  {evidenceSourceLabel(item) ? <span className="block">{evidenceSourceLabel(item)}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/** Officer-only. "Use draft" only hands the draft to the parent; nothing is sent. */
export function DraftsSection({ drafts, draftsUsable, disabledReason, onUseDraft, onOpenTarget }) {
  return (
    <Section title="Draft corrections" count={drafts.length}>
      <p className="text-sm text-ink-muted">
        Use draft copies the wording into your correction form. You review and edit it there; nothing is sent automatically.
      </p>
      {drafts.length === 0 ? (
        <p className="text-sm text-ink-muted">No correction drafts were suggested.</p>
      ) : (
        <ul className="space-y-3">
          {drafts.map((draft, index) => (
            <li key={index} className="rounded-lg border border-line p-3">
              <p className="text-sm text-ink">{draft.message}</p>
              <TargetButton target={draft.target} onOpenTarget={onOpenTarget} />
              <p className="mt-2 text-sm text-ink-muted">Evidence: <span className="font-mono">{draft.evidenceIds.join(', ')}</span></p>
              {onUseDraft ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!draftsUsable}
                    onClick={() => draftsUsable && onUseDraft(draft)}
                    className={buttonStyles({ size: 'sm' })}
                  >
                    Use draft
                  </button>
                  {!draftsUsable && disabledReason ? <span className="text-sm text-ink-muted">{disabledReason}</span> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function LimitationsSection({ limitations }) {
  if (!limitations.length) return null;
  return (
    <Section title="Limitations">
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
        {limitations.map((text, index) => <li key={index}>{text}</li>)}
      </ul>
    </Section>
  );
}
