import { useId, useMemo } from 'react';
import { StatusPill } from './components/StatusPill.jsx';
import {
  ChecklistSection, DraftsSection, EvidenceSection, FindingsSection, LimitationsSection, RuleChecksSection, SummarySection
} from './components/ReportSections.jsx';
import { AI_PANEL_STATE as S, APPLICANT_VISIBLE_EVIDENCE_KINDS, canUseDraft, describeAiError, isFixtureReport } from './panelContract.js';
import { formatDateTime } from './labels.js';

const WORDING = {
  OFFICER: {
    title: 'Analyse application',
    idle: 'Generate an evidence-linked summary, review priorities and draft corrections for this application.',
    run: 'Analyse application'
  },
  APPLICANT: {
    title: 'Check my application',
    idle: 'Check your saved application for missing documents or values that may need attention. This is optional and does not affect submission.',
    run: 'Check my application'
  }
};

/**
 * Displays one AI report. Presentation only: the parent screen fetches the report,
 * runs the POST, checks authorization and decides what each callback does.
 *
 * @param {object}   props
 * @param {object|null} props.report  AiReportData from the API (server-filtered for the audience)
 * @param {string}   props.state      AI_PANEL_STATE; use deriveAiPanelState()
 * @param {object}   [props.error]    ApiError from the last run (gives the error message/retry)
 * @param {'OFFICER'|'APPLICANT'} [props.audience]  wording before a report exists; report.audience wins
 * @param {Function} [props.onRun]        start an analysis
 * @param {Function} [props.onRetry]      retry after a failure (defaults to onRun)
 * @param {Function} [props.onUseDraft]   officer only: receives a draft to fill the correction form
 * @param {Function} [props.onOpenTarget] receives { field?, documentId? } to scroll/link in the parent
 */
export function AiAnalysisPanel({ report, state, error, audience = 'APPLICANT', onRun, onRetry, onUseDraft, onOpenTarget }) {
  const headingId = useId();
  const effectiveAudience = report?.audience ?? audience;
  const isOfficer = effectiveAudience === 'OFFICER';
  const wording = WORDING[isOfficer ? 'OFFICER' : 'APPLICANT'];
  // A READY/STALE state without a report has nothing to show; fall back to IDLE.
  const shownState = (state === S.READY || state === S.STALE) && !report ? S.IDLE : state;

  return (
    <section aria-labelledby={headingId} aria-busy={shownState === S.LOADING} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">AI review assistant · advisory</p>
          <h3 id={headingId} className="text-base font-semibold text-slate-900">{wording.title}</h3>
        </div>
        {report && (shownState === S.READY || shownState === S.STALE) ? <Provenance report={report} /> : null}
      </header>

      {shownState === S.IDLE ? <IdleView text={wording.idle} runLabel={wording.run} onRun={onRun} /> : null}
      {shownState === S.LOADING ? <LoadingView /> : null}
      {shownState === S.UNAVAILABLE || shownState === S.ERROR ? (
        <FailureView state={shownState} error={error} onRetry={onRetry ?? onRun} />
      ) : null}
      {shownState === S.READY || shownState === S.STALE ? (
        <ReportView
          report={report}
          state={shownState}
          isOfficer={isOfficer}
          onRun={onRun}
          onUseDraft={onUseDraft}
          onOpenTarget={onOpenTarget}
        />
      ) : null}

      <footer className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-600">
        AI output is advisory. It does not verify documents, decide eligibility or change the application.
        {isOfficer ? ' Officers make every decision.' : ' An officer reviews every submitted application.'}
      </footer>
    </section>
  );
}

/** Where the report came from: fixture vs live, cached, and when it was generated. */
function Provenance({ report }) {
  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <div className="flex flex-wrap justify-end gap-1">
        {isFixtureReport(report) ? (
          <StatusPill tone="warning" icon="◇">Fixture — not live AI output</StatusPill>
        ) : (
          <StatusPill tone="info" icon="●">Live analysis</StatusPill>
        )}
        {report.cached ? <StatusPill tone="neutral" icon="↺">Cached result</StatusPill> : null}
      </div>
      <p className="text-xs text-slate-500">
        Generated {formatDateTime(report.generatedAt)}
        <span className="block">
          Revision {report.applicationRevision} · {report.schemeVersion} · {report.promptVersion}
          {isFixtureReport(report) ? '' : ` · ${report.provider}/${report.model}`}
        </span>
      </p>
    </div>
  );
}

function PrimaryButton({ children, ...props }) {
  return (
    <button
      type="button"
      className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
      {...props}
    >
      {children}
    </button>
  );
}

function IdleView({ text, runLabel, onRun }) {
  return (
    <div className="space-y-3 px-5 py-5">
      <p className="text-sm text-slate-700">{text}</p>
      {onRun ? <PrimaryButton onClick={onRun}>{runLabel}</PrimaryButton> : null}
    </div>
  );
}

function LoadingView() {
  return (
    <div role="status" aria-live="polite" className="space-y-3 px-5 py-5">
      <p className="text-sm text-slate-700">Analysing the saved application. This can take up to 30 seconds.</p>
      <div aria-hidden="true" className="space-y-2">
        <div className="h-3 w-3/4 animate-pulse rounded bg-slate-200" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-200" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-slate-200" />
      </div>
      <PrimaryButton disabled>Analysing…</PrimaryButton>
    </div>
  );
}

function FailureView({ state, error, onRetry }) {
  const described = error
    ? describeAiError(error)
    : { title: state === S.UNAVAILABLE ? 'AI analysis is unavailable' : 'AI analysis failed', message: 'Manual review remains available.', retryable: true, requestId: null };
  const unavailable = state === S.UNAVAILABLE;
  return (
    <div className="px-5 py-5">
      <div
        role="alert"
        className={`rounded-md border px-4 py-3 text-sm ${unavailable ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}
      >
        <p className="font-semibold">{described.title}</p>
        <p className="mt-1">{described.message}</p>
        <p className="mt-1">No analysis result is shown, and nothing in the application was changed.</p>
        {described.requestId ? <p className="mt-1 text-xs opacity-80">Reference: {described.requestId}</p> : null}
        {described.retryable && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 rounded-md border border-current bg-white px-3 py-1.5 text-sm font-medium hover:bg-white/70"
          >
            Try again
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ReportView({ report, state, isOfficer, onRun, onUseDraft, onOpenTarget }) {
  // Defence in depth only; the server must already have filtered the applicant report.
  const evidence = useMemo(
    () => (isOfficer ? report.evidence : report.evidence.filter((item) => APPLICANT_VISIBLE_EVIDENCE_KINDS.includes(item.kind))),
    [report.evidence, isOfficer]
  );
  const evidenceById = useMemo(() => new Map(evidence.map((item) => [item.id, item])), [evidence]);
  const draftsUsable = canUseDraft({ report, state });
  const disabledReason = state === S.STALE
    ? 'Out of date — run the analysis again before using a draft.'
    : 'Drafts can only be used from a current, completed analysis.';

  return (
    <div className="divide-y divide-slate-100">
      {state === S.STALE ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          <p>
            <span className="font-semibold">This analysis is out of date.</span> The application or its documents changed after it was generated. Drafts are disabled until it is run again.
          </p>
          {onRun ? <PrimaryButton onClick={onRun}>Run again</PrimaryButton> : null}
        </div>
      ) : null}

      <SummarySection summary={report.summary} />
      <FindingsSection findings={report.findings} evidenceById={evidenceById} onOpenTarget={onOpenTarget} />
      {isOfficer ? (
        <DraftsSection
          drafts={report.correctionDrafts}
          draftsUsable={draftsUsable}
          disabledReason={disabledReason}
          onUseDraft={onUseDraft}
          onOpenTarget={onOpenTarget}
        />
      ) : null}
      <div className="grid divide-y divide-slate-100 md:grid-cols-2 md:divide-x md:divide-y-0">
        <ChecklistSection checklist={report.checklist} />
        <RuleChecksSection ruleChecks={report.ruleChecks} />
      </div>
      <EvidenceSection evidence={evidence} />
      <LimitationsSection limitations={report.limitations} />

      {state === S.READY && onRun ? (
        <div className="px-5 py-3">
          <button type="button" onClick={onRun} className="text-sm font-medium text-slate-700 underline underline-offset-2 hover:text-slate-950">
            Run again
          </button>
        </div>
      ) : null}
    </div>
  );
}
