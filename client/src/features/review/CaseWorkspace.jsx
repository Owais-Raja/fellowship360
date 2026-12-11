import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { openDocumentInNewTab } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Field, Textarea } from '../../components/ui/Field.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { HELP } from './help.jsx';
import { useNavigationGuard } from '../../components/unsavedChanges.js';
import { formatDay } from '../../lib/format.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { useSchemeNames } from '../applications/hooks.js';
import { useUnsavedChangesWarning } from '../applications/useUnsavedChangesWarning.js';
import { caseQueryKey, casesQueryKey } from './queryKeys.js';
import { CaseProgress } from './components/CaseProgress.jsx';
import { TabNav } from './components/TabNav.jsx';
import { ActionError } from './components/ActionError.jsx';
import { FIELDS, getPath, toInputValue } from '../applications/fields.js';
import { docVersionKey, fieldsForDocument, progressSteps, readiness, shortRef, START_STATUSES, tabCounts, TABS } from './caseModel.js';
import { CorrectionsTab } from './tabs/CorrectionsTab.jsx';
import { DecisionTab } from './tabs/DecisionTab.jsx';
import { DocumentsTab } from './tabs/DocumentsTab.jsx';
import { OverviewTab } from './tabs/OverviewTab.jsx';

const emptyCorrection = { field: '', documentId: '', reason: '', expectedAction: '', aiProvenance: null };
// Background OCR normally finishes in a few seconds; stop polling after about half a minute.
const OCR_MAX_POLLS = 30;

/**
 * Everything the officer does on one case. It owns the form drafts and the in-flight actions, so
 * switching tabs never loses what was typed. The tabs only show and collect; every rule is the server's.
 */
export function CaseWorkspace({ id, review, reload, api, EvidencePanel, AiAnalysisPanel }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const schemeName = useSchemeNames();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';

  const [analysis, setAnalysis] = useState(null);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [extractions, setExtractions] = useState({});
  const [retryingDocs, setRetryingDocs] = useState({});
  const [previews, setPreviews] = useState({});
  const [loadingPreview, setLoadingPreview] = useState({});
  const [previewErrors, setPreviewErrors] = useState({});
  const [correction, setCorrection] = useState(emptyCorrection);
  const [verification, setVerification] = useState({});
  const [docValues, setDocValues] = useState({}); // { [documentId]: { [field]: typed text } }
  const [decisionReason, setDecisionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Where to show `error`: next to the section whose action failed (null: top of the page).
  const [errorAt, setErrorAt] = useState(null);
  const [notice, setNotice] = useState(null); // { text, links } after a decision
  const [resolving, setResolving] = useState(null); // { id, note } while the resolve dialog is open
  const [deciding, setDeciding] = useState(null); // 'APPROVED' | 'REJECTED' while the confirmation is open
  const docRefs = useRef({});
  const previewUrlsRef = useRef({});
  const mountedRef = useRef(true);
  const guard = useNavigationGuard();
  const queryClient = useQueryClient();
  const [answering, setAnswering] = useState(null); // 'DELETE' while the officer confirms deleting the application

  const underReview = review.status === 'UNDER_REVIEW';
  const ref = shortRef({ id: review.applicationId, schemeCode: review.schemeCode });
  const steps = useMemo(() => progressSteps(review), [review]);
  const check = useMemo(() => readiness(review), [review]);
  const counts = tabCounts(review);

  const dirty = Boolean(
    correction.reason.trim() || correction.expectedAction.trim() || decisionReason.trim()
    || Object.values(docValues).some((entries) => Object.keys(entries ?? {}).length) || Object.values(verification).some((entry) => entry?.note?.trim())
  );
  useUnsavedChangesWarning(dirty);

  const goToTab = useCallback((key, extra = {}) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', key);
      for (const [name, value] of Object.entries(extra)) {
        if (value) next.set(name, value); else next.delete(name);
      }
      return next;
    });
  }, [setParams]);
  const tabHref = (key, anchor = '', docId = '') => {
    const next = new URLSearchParams(params);
    next.set('tab', key);
    if (docId) next.set('doc', docId);
    return `?${next.toString()}${anchor ? `#${anchor}` : ''}`;
  };
  // A link to "#confirm-value" (from the checklist) must scroll to that spot and move focus there,
  // also when it is on another tab, and also when the same link is used twice.
  const location = useLocation();
  useEffect(() => {
    const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (!target) return;
    target.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    target.focus?.({ preventScroll: true });
  }, [location.hash, location.key, tab]);

  const revokeAllPreviews = useCallback(() => {
    for (const url of Object.values(previewUrlsRef.current)) URL.revokeObjectURL?.(url);
    previewUrlsRef.current = {};
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; revokeAllPreviews(); };
  }, [revokeAllPreviews]);

  useEffect(() => {
    if (typeof api.latestAnalysis !== 'function') return undefined;
    let active = true;
    api.latestAnalysis(id).then((latest) => { if (active && latest) setAnalysis(latest); }).catch(() => {});
    return () => { active = false; };
  }, [api, id]);

  useEffect(() => {
    if (typeof api.getExtraction !== 'function') return undefined;
    let active = true;
    const currentDocs = (review.documents || []).filter((doc) => doc.isCurrent);
    Promise.all(currentDocs.map(async (doc) => {
      try {
        return [doc.id, await api.getExtraction(doc.id)];
      } catch {
        return [doc.id, doc.extraction ?? null];
      }
    })).then((entries) => { if (active) setExtractions(Object.fromEntries(entries)); });
    return () => { active = false; };
  }, [review, api]);

  async function act(work, keepAnalysis = false, scope = null) {
    setBusy(true);
    setError('');
    setErrorAt(scope);
    try {
      await work();
      if (!keepAnalysis) { setAnalysis(null); setAiError(null); }
      await reload();
      return true;
    } catch (failure) {
      if (failure.status === 409) {
        setAnalysis(null);
        setAiError(null);
        // Only an AI draft goes stale with the case; text the officer typed stays.
        setCorrection((current) => (current.aiProvenance ? emptyCorrection : current));
        await reload().catch(() => null);
      }
      setError(failure.status === 409
        ? `${failure.message} The latest version of this case is now shown. Check it, then try again.`
        : failure.message);
      return false;
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  /** The officer answers the applicant's request to delete. Deleting leaves nothing to reload, so it returns to the list. */
  async function answerDeletion(decision) {
    if (decision === 'KEEP') return act(() => api.answerDeletion(id, review.revision, 'KEEP'), false, 'deletion');
    setBusy(true);
    setError('');
    setErrorAt('deletion');
    try {
      await api.answerDeletion(id, review.revision, 'DELETE');
      queryClient.removeQueries({ queryKey: caseQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: casesQueryKey });
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'officer'] });
      navigate('/officer/cases', { state: { deletedCase: ref } });
      return true;
    } catch (failure) {
      if (failure.status === 409) await reload().catch(() => null);
      setError(failure.status === 409 ? `${failure.message} The latest version of this case is now shown.` : failure.message);
      return false;
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function runAnalysis() {
    setAiRunning(true);
    setAiError(null);
    setError('');
    setErrorAt(AiAnalysisPanel ? null : 'ai');
    try {
      const result = await api.analyse(id, review.revision);
      if (mountedRef.current) setAnalysis(result);
    } catch (failure) {
      if (!mountedRef.current) return;
      if (AiAnalysisPanel) setAiError(failure); else setError(failure.message);
      if (failure.status === 409) await reload().catch(() => null);
    } finally {
      if (mountedRef.current) setAiRunning(false);
    }
  }

  async function togglePreview(document) {
    if (typeof api.openDocument !== 'function') return;
    const key = docVersionKey(document);
    if (previewUrlsRef.current[key]) {
      URL.revokeObjectURL?.(previewUrlsRef.current[key]);
      delete previewUrlsRef.current[key];
      setPreviews((prev) => { const next = { ...prev }; delete next[key]; return next; });
      setPreviewErrors((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    setLoadingPreview((prev) => ({ ...prev, [key]: true }));
    setPreviewErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      const blob = await api.openDocument(document.id, document.version);
      if (!mountedRef.current) return;
      const url = URL.createObjectURL(blob);
      previewUrlsRef.current[key] = url;
      setPreviews((prev) => ({ ...prev, [key]: { url, mediaType: blob.type || document.mediaType || '' } }));
    } catch (failure) {
      if (mountedRef.current) setPreviewErrors((prev) => ({ ...prev, [key]: failure.message || 'The document could not be opened.' }));
    } finally {
      if (mountedRef.current) setLoadingPreview((prev) => ({ ...prev, [key]: false }));
    }
  }

  async function openDocumentTab(document) {
    if (typeof api.openDocument !== 'function') return;
    const key = docVersionKey(document);
    setPreviewErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      await openDocumentInNewTab(() => api.openDocument(document.id, document.version));
    } catch (failure) {
      if (mountedRef.current) setPreviewErrors((prev) => ({ ...prev, [key]: failure.message || 'The document could not be opened.' }));
    }
  }

  async function triggerExtraction(document) {
    if (typeof api.extract !== 'function') return;
    setRetryingDocs((prev) => ({ ...prev, [document.id]: true }));
    setError('');
    setErrorAt(`doc:${document.id}`);
    try {
      const accepted = await api.extract(document.id, { documentVersion: document.version });
      if (typeof api.getExtraction === 'function') {
        // Extraction runs in the background: poll until it finishes, as the server's pollAfterMs asks.
        const waitMs = Math.min(Math.max(Number(accepted?.pollAfterMs) || 1000, 250), 5000);
        let latest = await api.getExtraction(document.id);
        for (let attempt = 0; latest?.status === 'PROCESSING' && attempt < OCR_MAX_POLLS; attempt += 1) {
          if (!mountedRef.current) return;
          setExtractions((prev) => ({ ...prev, [document.id]: latest }));
          await new Promise((resolve) => { setTimeout(resolve, waitMs); });
          if (!mountedRef.current) return;
          latest = await api.getExtraction(document.id);
        }
        if (mountedRef.current) setExtractions((prev) => ({ ...prev, [document.id]: latest }));
      }
    } catch (failure) {
      if (mountedRef.current) setError(failure.message);
    } finally {
      if (mountedRef.current) setRetryingDocs((prev) => ({ ...prev, [document.id]: false }));
    }
  }

  function populateDraft(draft) {
    const target = draft.target || {};
    const current = review.documents.find((document) => document.id === target.documentId && document.isCurrent);
    setCorrection({
      field: target.field || '',
      documentId: target.documentId || '',
      reason: draft.message || '',
      expectedAction: '',
      documentVersion: current?.version,
      aiProvenance: analysis ? { analysisId: analysis.analysisId, sourceFingerprint: analysis.sourceFingerprint } : null
    });
    goToTab('corrections');
  }

  function handleOpenTarget(target = {}) {
    if (target.documentId) goToTab('documents', { doc: target.documentId });
    else if (target.field) goToTab('corrections');
  }

  function sendCorrection() {
    const target = {
      ...(correction.field ? { field: correction.field.trim() } : {}),
      ...(correction.documentId ? { documentId: correction.documentId, documentVersion: correction.documentVersion } : {})
    };
    const expectedAction = correction.expectedAction.trim();
    const item = { target, reason: correction.reason, ...(expectedAction ? { expectedAction } : {}) };
    if (correction.aiProvenance) item.aiProvenance = correction.aiProvenance;
    return act(async () => {
      await api.deficiency(id, review.revision, [item]);
      setCorrection(emptyCorrection);
      setAnalysis(null);
      setAiError(null);
    }, false, 'correction');
  }

  /**
   * The values this document supplies, as the officer sees them: what they typed, else what is already
   * confirmed from this very version, else what the applicant declared (to check against the file).
   */
  function valuesFor(document) {
    const confirmedNow = review.review?.confirmedInputs ?? [];
    return fieldsForDocument(review, document).map((field) => {
      const typed = docValues[document.id]?.[field];
      const saved = confirmedNow.find((item) => item.field === field && item.sourceDocumentId === document.id && item.sourceDocumentVersion === document.version);
      const value = typed ?? (saved ? toInputValue(saved.value) : toInputValue(getPath(review.declared ?? {}, field)));
      return { field, value };
    });
  }
  const setDocValue = (document, field, value) => setDocValues((current) => ({ ...current, [document.id]: { ...current[document.id], [field]: value } }));

  /**
   * One action for one reading of the file: verify this version (unless it already is), then confirm the
   * values it shows. Same two server calls as before; the officer no longer has to do them separately.
   */
  function verifyAndConfirm(document) {
    const note = verification[document.id]?.note?.trim();
    const entries = valuesFor(document);
    return act(async () => {
      if (document.verificationStatus !== 'VERIFIED_BY_OFFICER') {
        await api.verify(document.id, { documentVersion: document.version, status: 'VERIFIED_BY_OFFICER', ...(note ? { reason: note } : {}) });
      }
      if (entries.length) {
        const fresh = await reload();
        const replaced = new Set(entries.map((entry) => entry.field));
        const kept = (fresh.review?.confirmedInputs ?? []).filter((item) => !replaced.has(item.field));
        const added = entries.map(({ field, value }) => ({
          field, value: FIELDS[field]?.kind === 'number' ? Number(value) : value,
          sourceDocumentId: document.id, sourceDocumentVersion: document.version
        }));
        await api.confirm(id, fresh.revision, [...kept, ...added]);
      }
      setVerification((current) => ({ ...current, [document.id]: {} }));
      setDocValues((current) => ({ ...current, [document.id]: {} }));
    }, false, `doc:${document.id}`);
  }

  function verifyDocument(document, verdict) {
    const note = verification[document.id]?.note?.trim();
    return act(async () => {
      await api.verify(document.id, { documentVersion: document.version, status: verdict, ...(note ? { reason: note } : {}) });
      setVerification((current) => ({ ...current, [document.id]: {} }));
    }, false, `doc:${document.id}`);
  }

  async function decide(decision) {
    const reason = decisionReason.trim();
    const done = await act(async () => {
      await api.decide(id, review.revision, decision, reason);
      setDecisionReason('');
    }, false, 'decision');
    if (done) {
      setNotice({
        decision,
        text: decision === 'APPROVED'
          ? `Scrutiny approved for ${ref}. The applicant can see your decision. This case now counts in the ${review.schemeCode} merit rankings.`
          : `${ref} was rejected. The applicant can see that the application was not approved, and your reason.`
      });
      goToTab('decision');
    }
  }

  const errorFor = (scope) => (error && errorAt === scope ? <ActionError message={error} /> : null);
  const ctx = {
    id, review, api, tab, goToTab, tabHref, errorFor, busy, act, underReview, check, ref,
    EvidencePanel, AiAnalysisPanel,
    analysis, aiRunning, aiError, runAnalysis, populateDraft, handleOpenTarget,
    extractions, retryingDocs, triggerExtraction,
    previews, loadingPreview, previewErrors, togglePreview, openDocumentTab, docRefs,
    correction, setCorrection, sendCorrection, resolving, setResolving,
    verification, setVerification, verifyDocument, verifyAndConfirm, valuesFor, setDocValue,
    decisionReason, setDecisionReason, deciding, setDeciding, decide, notice
  };

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm">
        <Link
          to="/officer/cases"
          onClick={(event) => { guard(event, () => navigate('/officer/cases')); }}
          className="font-medium text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover"
        >
          Cases
        </Link>
        <ChevronRight aria-hidden="true" className="size-4 text-ink-muted" />
        <span aria-current="page" className="font-mono text-ink-muted">{ref}</span>
      </nav>

      <motion.header
        aria-labelledby="case-title"
        className="space-y-5 rounded-xl border border-line bg-surface px-5 py-5"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 id="case-title" className="font-mono text-2xl font-semibold text-ink md:text-3xl">{ref}</h1>
              <StatusBadge status={review.status} />
            </div>
            <p className="text-base text-ink-muted">
              {schemeName(review.schemeCode) ?? review.schemeCode}
              {review.applicantName ? ` · ${review.applicantName}` : ''}
              {formatDay(review.submittedAt) ? ` · Submitted ${formatDay(review.submittedAt)}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {START_STATUSES.includes(review.status) ? (
              <Button disabled={busy} onClick={() => act(() => api.start(id, review.revision), false, 'header')}>Start review</Button>
            ) : null}
            {!AiAnalysisPanel && underReview ? (
              <Button variant="secondary" disabled={busy || aiRunning} onClick={runAnalysis}>Analyse application</Button>
            ) : null}
          </div>
        </div>
        {errorFor('header')}
        {errorFor('ai')}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-ink">Progress</h2>
          <InfoTip label="Progress">{HELP.progress}</InfoTip>
        </div>
        <CaseProgress steps={steps} />
        <details className="border-t border-line pt-3 text-sm">
          <summary className="inline-flex min-h-8 cursor-pointer items-center font-medium text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover">Case details</summary>
          <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-3">
            <div className="min-w-0"><dt className="text-ink-muted">Case number</dt><dd className="break-all font-mono text-ink">{review.applicationId}</dd></div>
            <div><dt className="text-ink-muted">Scheme rules version</dt><dd className="text-ink">{review.schemeVersion}</dd></div>
            <div><dt className="text-ink-muted">Saved version of this case</dt><dd className="text-ink">{review.revision}</dd></div>
          </dl>
        </details>
      </motion.header>

      {error && !errorAt ? <ActionError message={error} /> : null}
      {review.deletionRequestedAt ? (
        <Alert
          tone="warning"
          role="status"
          title="The applicant asked to delete this application"
          data-testid="deletion-request"
          actions={(
            <>
              <Button variant="danger" size="sm" disabled={busy} onClick={() => setAnswering('DELETE')}>Delete the application</Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => answerDeletion('KEEP')}>Keep it and carry on</Button>
            </>
          )}
        >
          <p>
            They asked on {formatDay(review.deletionRequestedAt)} and do not want to take part any more. Nothing is deleted until you agree.
            Approving or rejecting the application instead leaves it as a record.
          </p>
          {errorFor('deletion')}
        </Alert>
      ) : null}
      {notice ? (
        <Alert tone={notice.decision === 'APPROVED' ? 'success' : 'info'} role="status">
          <p className="font-semibold">{notice.text}</p>
          <p className="flex flex-wrap gap-x-4">
            {notice.decision === 'APPROVED' ? <Link to="/officer/merit" className="font-medium text-primary underline underline-offset-4">View merit rankings</Link> : null}
            <Link to="/officer/cases" className="font-medium text-primary underline underline-offset-4">Back to cases</Link>
          </p>
        </Alert>
      ) : null}

      <TabNav
        label="Case sections"
        active={tab}
        items={[
          { key: 'overview', label: 'Overview', to: tabHref('overview') },
          { key: 'documents', label: 'Documents', count: counts.documents, to: tabHref('documents') },
          { key: 'corrections', label: 'Corrections', count: counts.corrections || undefined, to: tabHref('corrections') },
          { key: 'decision', label: 'Decision', to: tabHref('decision') }
        ]}
      />

      <div id="case-tab-body">
        {tab === 'overview' ? <OverviewTab ctx={ctx} /> : null}
        {tab === 'documents' ? <DocumentsTab ctx={ctx} /> : null}
        {tab === 'corrections' ? <CorrectionsTab ctx={ctx} /> : null}
        {tab === 'decision' ? <DecisionTab ctx={ctx} /> : null}
      </div>

      <Dialog
        open={answering === 'DELETE'}
        onClose={() => setAnswering(null)}
        title={`Delete ${ref}?`}
        description="The application, its documents and your review of it are removed for good. This cannot be undone."
        actions={(
          <>
            <Button variant="secondary" onClick={() => setAnswering(null)}>Cancel</Button>
            <Button variant="danger" disabled={busy} onClick={() => { setAnswering(null); answerDeletion('DELETE'); }}>Yes, delete it</Button>
          </>
        )}
      />

      <Dialog
        open={Boolean(resolving)}
        onClose={() => setResolving(null)}
        title="Resolve this correction?"
        description="Check the applicant's response and any replacement document first. Your note is recorded."
        actions={(
          <>
            <Button variant="secondary" onClick={() => setResolving(null)}>Cancel</Button>
            <Button
              disabled={busy || !resolving?.note.trim()}
              onClick={() => {
                const { id: deficiencyId, note } = resolving;
                setResolving(null);
                act(() => api.resolve(deficiencyId, review.revision, note), false, 'resolve');
              }}
            >
              Resolve correction
            </Button>
          </>
        )}
      >
        <Field id="resolution-note" label="Resolution note" help={HELP.resolutionNote}>
          <Textarea value={resolving?.note ?? ''} onChange={(event) => setResolving((current) => ({ ...current, note: event.target.value }))} />
        </Field>
      </Dialog>

      <Dialog
        open={Boolean(deciding)}
        onClose={() => setDeciding(null)}
        title={deciding === 'APPROVED' ? `Approve ${ref}?` : `Reject ${ref}?`}
        description={deciding === 'APPROVED'
          ? 'The applicant will see that scrutiny is complete. This is not a scholarship award.'
          : 'The applicant will see that the application was not approved, and your reason.'}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setDeciding(null)}>Cancel</Button>
            <Button
              variant={deciding === 'REJECTED' ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() => {
                const decision = deciding;
                setDeciding(null);
                decide(decision);
              }}
            >
              {deciding === 'APPROVED' ? 'Yes, approve' : 'Yes, reject'}
            </Button>
          </>
        )}
      >
        {decisionReason.trim()
          ? <p className="text-sm text-ink"><span className="font-medium">Your reason:</span> {decisionReason.trim()}</p>
          : <p className="text-sm text-ink-muted">No reason entered.</p>}
      </Dialog>
    </div>
  );
}
