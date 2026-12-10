import { motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { openDocumentInNewTab } from '../../api/client.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Field, Input, Select, Textarea } from '../../components/ui/Field.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { LoadingState } from '../../components/ui/StateViews.jsx';
import { Table, Td, Th } from '../../components/ui/Table.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { buttonStyles, cx, linkStyles } from '../../components/ui/styles.js';
import { deriveAiPanelState } from '../ai/panelContract.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO, VERIFICATION_LABELS, documentLabel, fieldLabel } from '../applications/fields.js';

const emptyCorrection = { field: '', documentId: '', reason: '', expectedAction: '', aiProvenance: null };
const statusLabel = (status) => STATUS_INFO[status]?.label ?? status;
const VERIFICATION_TONES = { PENDING_REVIEW: 'info', VERIFIED_BY_OFFICER: 'success', NEEDS_CORRECTION: 'warning' };
const DEFICIENCY_TONES = { OPEN: 'warning', RESPONDED: 'info', RESOLVED: 'success' };
const DEFICIENCY_OFFICER_LABELS = { OPEN: 'Open with applicant', RESPONDED: 'Applicant responded', RESOLVED: 'Resolved' };
/** Allowed values plus the current one (an AI draft may name a target outside the list), without duplicates. */
const withCurrent = (allowed, current) => [...new Set([...(allowed || []), ...(current ? [current] : [])])];
const schemeCodes = ['NFST', 'NOS'];
const reviewStatuses = ['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'APPROVED', 'REJECTED'];
// Background OCR normally finishes in a few seconds; stop polling after about half a minute.
const OCR_MAX_POLLS = 30;
const docVersionKey = (document) => `${document.id}:${document.version}`;

function mediaLabel(mediaType) {
  if (!mediaType) return '';
  if (mediaType === 'application/pdf') return 'PDF';
  return mediaType.replace('image/', '').toUpperCase();
}

function DocumentPreview({ preview, label }) {
  if (preview.mediaType === 'application/pdf') {
    return <iframe title={label} src={preview.url} className="h-[32rem] w-full rounded-lg border border-line bg-page" />;
  }
  if (preview.mediaType.startsWith('image/')) {
    return (
      <div className="overflow-auto rounded-lg border border-line bg-page p-2">
        <img src={preview.url} alt={label} className="mx-auto max-h-[32rem] w-auto max-w-full object-contain" />
      </div>
    );
  }
  return (
    <p className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm text-ink-muted">
      Inline preview is unavailable for this file type. Use Open in new tab to inspect it.
    </p>
  );
}

function declaredForDocument(declared, document, schemeCode) {
  if (document?.type !== 'MARKSHEET' || !declared) return undefined;
  const percentage = schemeCode === 'NOS'
    ? declared?.academics?.qualifyingPercent
    : declared?.academics?.pgPercent;
  return percentage == null ? undefined : { percentage };
}

export function OfficerReviewApp({ api, EvidencePanel, AiAnalysisPanel }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const schemeCode = schemeCodes.includes(searchParams.get('schemeCode')) ? searchParams.get('schemeCode') : '';
  const status = reviewStatuses.includes(searchParams.get('status')) ? searchParams.get('status') : '';
  const [queue, setQueue] = useState([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [review, setReview] = useState(null);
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
  const [confirmed, setConfirmed] = useState({ field: '', value: '', sourceDocumentId: '', ocrOverrideReason: '' });
  const [decisionReason, setDecisionReason] = useState('');
  const [merit, setMerit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Where to show `error`: next to the section whose action failed (null: top of the page).
  const [errorAt, setErrorAt] = useState(null);
  const [resolving, setResolving] = useState(null); // { id, note } while the resolve dialog is open
  const [deciding, setDeciding] = useState(null); // 'APPROVED' | 'REJECTED' while the confirmation is open
  const correctionSectionRef = useRef(null);
  const docRefs = useRef({});
  const previewUrlsRef = useRef({});
  const mountedRef = useRef(true);
  const queueRequest = useRef(0);
  const filterKey = `${schemeCode}:${status}`;
  const currentFilter = useRef(filterKey);
  currentFilter.current = filterKey;
  const currentSelection = useRef(selectedId);
  currentSelection.current = selectedId;

  const loadQueue = useCallback(async () => {
    if (currentFilter.current !== filterKey) return;
    const request = ++queueRequest.current;
    setQueueLoading(true);
    try {
      const cases = await api.queue({ schemeCode, status });
      if (request === queueRequest.current && currentFilter.current === filterKey) setQueue(cases);
    } catch (failure) {
      if (request === queueRequest.current && currentFilter.current === filterKey) setError(failure.message);
    } finally {
      if (request === queueRequest.current && currentFilter.current === filterKey) setQueueLoading(false);
    }
  }, [api, schemeCode, status, filterKey]);
  const loadReview = useCallback((applicationId) => api.review(applicationId), [api]);
  useEffect(() => {
    // The previous rows stay until the new ones arrive, so the list glides instead of flashing empty.
    loadQueue();
    return () => { queueRequest.current += 1; };
  }, [loadQueue]);
  useEffect(() => {
    setSelectedId(null);
    setReview(null);
  }, [schemeCode, status]);

  function setFilter(key, value) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }

  const revokeAllPreviews = useCallback(() => {
    for (const url of Object.values(previewUrlsRef.current)) {
      URL.revokeObjectURL?.(url);
    }
    previewUrlsRef.current = {};
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      revokeAllPreviews();
    };
  }, [revokeAllPreviews]);

  useEffect(() => {
    revokeAllPreviews();
    setPreviews({});
    setLoadingPreview({});
    setPreviewErrors({});
    if (!selectedId) return;
    let active = true;
    setReview(null);
    setError(''); // an error from the previous case must not stay on screen for this one
    setErrorAt(null);
    setResolving(null);
    setDeciding(null);
    setAnalysis(null);
    setAiRunning(false);
    setAiError(null);
    setExtractions({});
    setRetryingDocs({});
    setMerit(null);
    setCorrection(emptyCorrection);
    setVerification({});
    setConfirmed({ field: '', value: '', sourceDocumentId: '', ocrOverrideReason: '' });
    setDecisionReason('');
    loadReview(selectedId)
      .then((record) => { if (active) setReview(record); })
      .catch((failure) => { if (active) setError(failure.message); });
    if (typeof api.latestAnalysis === 'function') {
      api.latestAnalysis(selectedId)
        .then((latest) => { if (active && latest) setAnalysis(latest); })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [selectedId, loadReview, api, revokeAllPreviews]);

  useEffect(() => {
    if (!review || typeof api.getExtraction !== 'function') return;
    let active = true;
    const currentDocs = (review.documents || []).filter((doc) => doc.isCurrent);
    Promise.all(currentDocs.map(async (doc) => {
      try {
        const result = await api.getExtraction(doc.id);
        return [doc.id, result];
      } catch {
        return [doc.id, doc.extraction ?? null];
      }
    })).then((entries) => {
      if (active) setExtractions(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [review, api]);

  async function act(work, keepAnalysis = false, scope = null) {
    const actionCaseId = selectedId;
    setBusy(true);
    setError('');
    setErrorAt(scope);
    try {
      await work();
      if (!keepAnalysis) {
        setAnalysis(null);
        setAiError(null);
      }
      if (actionCaseId) {
        const record = await loadReview(actionCaseId);
        if (currentSelection.current === actionCaseId) setReview(record);
      }
      await loadQueue();
    } catch (failure) {
      if (failure.status === 409) {
        setAnalysis(null);
        setAiError(null);
        setCorrection(emptyCorrection);
        if (actionCaseId) {
          const record = await loadReview(actionCaseId).catch(() => null);
          if (record && currentSelection.current === actionCaseId) setReview(record);
        }
      }
      setError(failure.status === 409 ? `${failure.message} Refresh and re-analyse before using an AI draft.` : failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function runAnalysis() {
    if (!review || !selectedId) return;
    const applicationId = selectedId;
    setAiRunning(true);
    setAiError(null);
    setError('');
    setErrorAt(AiAnalysisPanel ? null : 'ai');
    try {
      const result = await api.analyse(applicationId, review.revision);
      if (currentSelection.current === applicationId) setAnalysis(result);
    } catch (failure) {
      if (currentSelection.current !== applicationId) return;
      if (AiAnalysisPanel) {
        setAiError(failure);
      } else {
        setError(failure.message);
      }
      if (failure.status === 409) {
        const record = await loadReview(applicationId).catch(() => null);
        if (record && currentSelection.current === applicationId) setReview(record);
      }
    } finally {
      if (currentSelection.current === applicationId) setAiRunning(false);
    }
  }

  async function togglePreview(document) {
    if (typeof api.openDocument !== 'function') return;
    const key = docVersionKey(document);
    if (previewUrlsRef.current[key]) {
      URL.revokeObjectURL?.(previewUrlsRef.current[key]);
      delete previewUrlsRef.current[key];
      setPreviews((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setPreviewErrors((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    const caseId = selectedId;
    setLoadingPreview((prev) => ({ ...prev, [key]: true }));
    setPreviewErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      const blob = await api.openDocument(document.id, document.version);
      if (!mountedRef.current || currentSelection.current !== caseId) return;
      const url = URL.createObjectURL(blob);
      previewUrlsRef.current[key] = url;
      setPreviews((prev) => ({ ...prev, [key]: { url, mediaType: blob.type || document.mediaType || '' } }));
    } catch (failure) {
      if (mountedRef.current && currentSelection.current === caseId) {
        setPreviewErrors((prev) => ({ ...prev, [key]: failure.message || 'The document could not be opened.' }));
      }
    } finally {
      if (mountedRef.current && currentSelection.current === caseId) {
        setLoadingPreview((prev) => ({ ...prev, [key]: false }));
      }
    }
  }

  async function openDocumentTab(document) {
    if (typeof api.openDocument !== 'function') return;
    const key = docVersionKey(document);
    const caseId = selectedId;
    setPreviewErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      await openDocumentInNewTab(() => api.openDocument(document.id, document.version));
    } catch (failure) {
      if (mountedRef.current && currentSelection.current === caseId) {
        setPreviewErrors((prev) => ({ ...prev, [key]: failure.message || 'The document could not be opened.' }));
      }
    }
  }

  async function triggerExtraction(document) {
    if (typeof api.extract !== 'function') return;
    setRetryingDocs((prev) => ({ ...prev, [document.id]: true }));
    setError('');
    setErrorAt(`doc:${document.id}`);
    const caseId = selectedId;
    try {
      const accepted = await api.extract(document.id, { documentVersion: document.version });
      if (typeof api.getExtraction === 'function') {
        // Extraction runs in the background: poll until it finishes, as the server's pollAfterMs asks.
        const waitMs = Math.min(Math.max(Number(accepted?.pollAfterMs) || 1000, 250), 5000);
        let latest = await api.getExtraction(document.id);
        for (let attempt = 0; latest?.status === 'PROCESSING' && attempt < OCR_MAX_POLLS; attempt += 1) {
          if (currentSelection.current !== caseId) return;
          setExtractions((prev) => ({ ...prev, [document.id]: latest }));
          await new Promise((resolve) => { setTimeout(resolve, waitMs); });
          if (currentSelection.current !== caseId) return;
          latest = await api.getExtraction(document.id);
        }
        if (currentSelection.current === caseId) setExtractions((prev) => ({ ...prev, [document.id]: latest }));
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRetryingDocs((prev) => ({ ...prev, [document.id]: false }));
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
    correctionSectionRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }

  function handleOpenTarget(target = {}) {
    if (target.documentId && docRefs.current[target.documentId]) {
      docRefs.current[target.documentId].scrollIntoView?.({ behavior: 'smooth' });
    } else if (target.field) {
      correctionSectionRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }

  function sendCorrection() {
    const target = {
      ...(correction.field ? { field: correction.field.trim() } : {}),
      ...(correction.documentId ? {
        documentId: correction.documentId, documentVersion: correction.documentVersion
      } : {})
    };
    const expectedAction = correction.expectedAction.trim();
    const item = {
      target,
      reason: correction.reason,
      ...(expectedAction ? { expectedAction } : {})
    };
    if (correction.aiProvenance) item.aiProvenance = correction.aiProvenance;
    return act(async () => {
      await api.deficiency(selectedId, review.revision, [item]);
      setCorrection(emptyCorrection);
      setAnalysis(null);
      setAiError(null);
    }, false, 'correction');
  }

  function saveConfirmedInput() {
    const source = review.documents.find((item) => item.id === confirmed.sourceDocumentId && item.isCurrent);
    const numeric = Number(confirmed.value);
    const value = Number.isFinite(numeric) && confirmed.value.trim() !== '' ? numeric : confirmed.value;
    const existing = review.review.confirmedInputs || [];
    const updated = [...existing.filter((item) => item.field !== confirmed.field), { field: confirmed.field, value,
      sourceDocumentId: source.id, sourceDocumentVersion: source.version,
      ...(confirmed.ocrOverrideReason ? { ocrOverrideReason: confirmed.ocrOverrideReason } : {}) }];
    act(() => api.confirm(selectedId, review.revision, updated), false, 'confirm');
  }

  const errorFor = (scope) => (error && errorAt === scope ? <ActionError message={error} /> : null);
  const currentDocuments = review ? review.documents.filter((item) => item.isCurrent) : [];
  const underReview = review?.status === 'UNDER_REVIEW';
  const sections = review ? [
    ['case-documents', 'Documents'],
    ['case-ai', 'AI analysis', Boolean(AiAnalysisPanel || analysis)],
    ['case-correction', 'Request correction', underReview],
    ['case-deficiencies', 'Corrections'],
    ['case-confirm', 'Confirm inputs', underReview],
    ['case-decision', 'Decision', underReview],
    ['case-merit', 'Merit preview', Boolean(review.cycleId)]
  ].filter(([, , shown]) => shown !== false) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review queue"
        description="Open a case to inspect documents and decide."
        actions={<Link to="/officer/dashboard" className={buttonStyles({ variant: 'secondary' })}>Dashboard</Link>}
      />
      {error && !errorAt ? <ActionError message={error} /> : null}

      <div className="grid gap-4 min-[1100px]:grid-cols-[280px_minmax(0,1fr)] min-[1100px]:items-start">
        <section aria-label="Review queue" className="overflow-hidden rounded-xl border border-line bg-surface min-[1100px]:sticky min-[1100px]:top-4 min-[1100px]:flex min-[1100px]:max-h-[calc(100vh-2rem)] min-[1100px]:flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="text-xl font-semibold text-ink">Queue</h2>
            <span className="text-sm tabular-nums text-ink-muted">{queue.length} {queue.length === 1 ? 'case' : 'cases'}</span>
          </div>
          <div className="px-4 pt-4">
            <div className="grid grid-cols-2 gap-3 min-[1100px]:grid-cols-1">
              <Field id="queue-scheme" label="Scheme">
                <Select value={schemeCode} onChange={(event) => setFilter('schemeCode', event.target.value)}>
                  <option value="">All</option>
                  {schemeCodes.map((code) => <option key={code} value={code}>{code}</option>)}
                </Select>
              </Field>
              <Field id="queue-status" label="Status">
                <Select value={status} onChange={(event) => setFilter('status', event.target.value)}>
                  <option value="">All</option>
                  {reviewStatuses.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}
                </Select>
              </Field>
            </div>
          </div>
          <div className="mt-3 min-h-0 min-[1100px]:overflow-y-auto">
            {queueLoading && queue.length === 0 ? (
              <div className="px-4"><LoadingState label="Loading queue…" /></div>
            ) : queue.length ? (
              <ul aria-busy={queueLoading} className={cx('divide-y divide-line transition-opacity duration-150', queueLoading && 'opacity-60')}>
                {queue.map((item) => {
                  const selected = item.id === selectedId;
                  return (
                    <motion.li key={item.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}>
                      <button
                        type="button"
                        disabled={busy}
                        aria-current={selected ? 'true' : undefined}
                        aria-label={`${item.id}, ${item.schemeCode}, ${statusLabel(item.status)}, revision ${item.revision}`}
                        onClick={() => setSelectedId(item.id)}
                        className={cx(
                          'grid w-full gap-1 px-3.5 py-3 text-left transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60',
                          selected && 'bg-primary-subtle shadow-[inset_3px_0_0_var(--color-primary)] hover:bg-primary-subtle'
                        )}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-sm font-bold text-ink">{item.id}</span>
                          <span className="shrink-0 text-sm text-ink-muted">{item.schemeCode}</span>
                        </span>
                        <StatusBadge status={item.status} className="w-full" />
                      </button>
                    </motion.li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-4 py-6 text-sm text-ink-muted">No applications in this queue.</p>
            )}
          </div>
        </section>

        <div className="min-w-0">
          {!(review && selectedId) ? (
            <div className="rounded-xl border border-dashed border-line-strong px-6 py-12 text-center text-sm text-ink-muted">
              {selectedId ? <LoadingState label="Loading application…" /> : 'Choose an application from the queue to review it.'}
            </div>
          ) : (
            <motion.section
              key={selectedId}
              aria-label="Review workspace"
              className="space-y-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            >
              <div className="space-y-4 rounded-xl border border-line bg-surface px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-mono text-xl font-semibold text-ink">{review.applicationId}</h2>
                      <StatusBadge status={review.status} />
                    </div>
                    <p className="text-sm text-ink-muted">
                      {review.schemeCode} · configuration {review.schemeVersion} · revision {review.revision}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['SUBMITTED', 'RESUBMITTED'].includes(review.status) ? (
                      <Button disabled={busy} onClick={() => act(() => api.start(selectedId, review.revision), false, 'header')}>Start review</Button>
                    ) : null}
                    {!AiAnalysisPanel && underReview ? (
                      <Button variant="secondary" disabled={busy || aiRunning} onClick={runAnalysis}>Analyse application</Button>
                    ) : null}
                  </div>
                </div>
                {errorFor('header')}
                {errorFor('ai')}
                <nav aria-label="Case sections" className="border-t border-line pt-3">
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {sections.map(([id, label]) => <li key={id}><a href={`#${id}`} className={linkStyles}>{label}</a></li>)}
                  </ul>
                </nav>
              </div>

              <div className="grid gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_360px] min-[1100px]:items-start">
              <div className="min-w-0 space-y-4">
              <CaseSection id="case-documents" title="Documents and evidence">
                <div className="space-y-4">
                  {review.documents.map((document) => {
                    const docKey = docVersionKey(document);
                    const preview = previews[docKey];
                    const docFormat = mediaLabel(document.mediaType);
                    const label = `${documentLabel(document.type)} version ${document.version}`;
                    const officerTools = (
                      <>
                        {typeof api.openDocument === 'function' ? (
                          <div className="space-y-3 border-t border-line pt-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-medium text-ink">
                                Uploaded file{docFormat ? ` · ${docFormat}` : ''}
                              </span>
                              <div className="flex flex-wrap gap-2">
                                <Button variant="secondary" size="sm" disabled={Boolean(loadingPreview[docKey])} onClick={() => togglePreview(document)}>
                                  {loadingPreview[docKey] ? 'Loading preview…' : preview ? 'Hide preview' : 'Preview document'}
                                  <span className="sr-only"> {label}</span>
                                </Button>
                                <Button variant="tertiary" size="sm" onClick={() => openDocumentTab(document)}>
                                  Open in new tab
                                  <span className="sr-only"> {label}</span>
                                </Button>
                              </div>
                            </div>
                            {previewErrors[docKey] ? <ActionError message={previewErrors[docKey]} /> : null}
                            {preview ? <DocumentPreview preview={preview} label={label} /> : null}
                          </div>
                        ) : null}
                        {errorFor(`doc:${document.id}`)}
                        {underReview && document.isCurrent ? (
                          <fieldset className="space-y-3 border-t border-line pt-4">
                            <legend className="float-left mb-1 w-full text-sm font-semibold text-ink">Record your verification</legend>
                            <div className="clear-left grid gap-3 sm:grid-cols-2">
                              <Field id={`verify-${document.id}-method`} label="Method">
                                <Input value={verification[document.id]?.method || ''} onChange={(event) => setVerification({ ...verification, [document.id]: { ...verification[document.id], method: event.target.value } })} placeholder="Actual review method" />
                              </Field>
                              <Field id={`verify-${document.id}-reason`} label="Reason">
                                <Input value={verification[document.id]?.reason || ''} onChange={(event) => setVerification({ ...verification, [document.id]: { ...verification[document.id], reason: event.target.value } })} />
                              </Field>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {['VERIFIED_BY_OFFICER', 'NEEDS_CORRECTION'].map((verdict) => (
                                <Button
                                  key={verdict}
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={() => act(() => api.verify(document.id, { documentVersion: document.version, status: verdict, ...verification[document.id] }), false, `doc:${document.id}`)}
                                >
                                  {verdict === 'VERIFIED_BY_OFFICER' ? 'Verify current version' : 'Flag for correction'}
                                </Button>
                              ))}
                            </div>
                          </fieldset>
                        ) : null}
                      </>
                    );
                    return (
                      <article
                        key={`${document.id}-${document.version}`}
                        ref={(el) => { if (document.isCurrent && el) docRefs.current[document.id] = el; }}
                        className="scroll-mt-4"
                      >
                        {EvidencePanel ? (
                          <EvidencePanel
                            document={document}
                            extraction={document.isCurrent ? (extractions[document.id] ?? document.extraction ?? null) : null}
                            declared={declaredForDocument(review.declared, document, review.schemeCode)}
                            onRetry={api.extract && document.isCurrent ? () => triggerExtraction(document) : undefined}
                            retrying={Boolean(retryingDocs[document.id])}
                          >
                            {officerTools}
                          </EvidencePanel>
                        ) : (
                          <div className="rounded-xl border border-line bg-surface">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                              <h4 className="font-semibold text-ink">
                                {documentLabel(document.type)}
                                <span className="font-normal text-ink-muted"> · version {document.version}{document.isCurrent ? ' (current)' : ' (historical)'}</span>
                              </h4>
                              <Tag tone={VERIFICATION_TONES[document.verificationStatus] ?? 'neutral'}>
                                {VERIFICATION_LABELS[document.verificationStatus] ?? document.verificationStatus}
                              </Tag>
                            </div>
                            <div className="space-y-4 px-5 py-4">
                              <pre className="overflow-x-auto rounded-lg bg-surface-muted p-3 font-mono text-sm text-ink">{JSON.stringify(document.extraction || {}, null, 2)}</pre>
                              {officerTools}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </CaseSection>

              <CaseSection id="case-deficiencies" title="Corrections requested">
                {review.deficiencies.length ? (
                  <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                    {review.deficiencies.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                        <div className="min-w-0 space-y-1 text-sm">
                          <Tag tone={DEFICIENCY_TONES[item.status] ?? 'neutral'}>{DEFICIENCY_OFFICER_LABELS[item.status] ?? item.status}</Tag>
                          <p className="text-ink">{item.reason}</p>
                          {item.expectedAction ? <p className="text-ink-muted">Expected: {item.expectedAction}</p> : null}
                        </div>
                        {item.status === 'RESPONDED' && underReview ? (
                          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setResolving({ id: item.id, note: '' })}>Resolve after re-review</Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-ink-muted">No deficiencies.</p>}
                {errorFor('resolve')}
              </CaseSection>
              </div>

              <div className="min-w-0 space-y-4">
              {AiAnalysisPanel ? (
                <section id="case-ai" aria-label="AI analysis" className="scroll-mt-4">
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
                </section>
              ) : (analysis ? (
                <section id="case-ai" aria-label="AI analysis" className="scroll-mt-4 space-y-3 rounded-xl border border-line bg-surface px-5 py-4">
                  <h3 className="text-base font-semibold text-ink">AI analysis — advisory</h3>
                  <p className="text-sm text-ink">{analysis.summary}</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink">{(analysis.findings || []).map((item, index) => <li key={index}>{item.message} · Evidence: {(item.evidenceIds || []).join(', ') || 'None cited'}</li>)}</ul>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">{(analysis.limitations || []).map((item, index) => <li key={index}>{item}</li>)}</ul>
                  <h4 className="font-semibold text-ink">Draft corrections</h4>
                  {(analysis.correctionDrafts || []).map((draft, index) => (
                    <div key={index} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
                      <div><p className="text-ink">{draft.message}</p><small className="text-ink-muted">Evidence: {(draft.evidenceIds || []).join(', ') || 'None cited'}</small></div>
                      <Button variant="secondary" size="sm" disabled={analysis.isStale} onClick={() => populateDraft(draft)}>Use draft</Button>
                    </div>
                  ))}
                </section>
              ) : null)}

              {underReview ? (
                <section ref={correctionSectionRef} id="case-correction" aria-label="Request correction" className="scroll-mt-4 rounded-xl border border-line bg-surface">
                  <div className="border-b border-line px-5 py-4">
                    <h3 className="text-xl font-semibold text-ink">Request correction</h3>
                    <p className="mt-1 text-sm text-ink-muted">Name the field or document, say what is wrong and what the applicant should do.</p>
                  </div>
                  <div className="space-y-4 px-5 py-4">
                    {correction.aiProvenance ? <Alert tone="info">AI draft loaded. Inspect and edit before sending.</Alert> : null}
                    <div className="grid gap-4 sm:max-[1099px]:grid-cols-2">
                      <Field id="correction-field" label="Field target">
                        <Select value={correction.field} onChange={(event) => setCorrection({ ...correction, field: event.target.value })}>
                          <option value="">No field</option>
                          {withCurrent(review.allowedFieldTargets, correction.field).map((field) => <option key={field} value={field}>{fieldLabel(field)}</option>)}
                        </Select>
                      </Field>
                      <Field id="correction-document" label="Document target">
                        <Select value={correction.documentId} onChange={(event) => {
                          const document = review.documents.find((item) => item.id === event.target.value && item.isCurrent);
                          setCorrection({ ...correction, documentId: event.target.value, documentVersion: document?.version });
                        }}>
                          <option value="">Select current document</option>
                          {currentDocuments.map((item) => <option key={item.id} value={item.id}>{documentLabel(item.type)} (version {item.version})</option>)}
                        </Select>
                      </Field>
                    </div>
                    <Field id="correction-reason" label="Reason">
                      <Textarea value={correction.reason} onChange={(event) => setCorrection({ ...correction, reason: event.target.value })} />
                    </Field>
                    <Field id="correction-action" label="Expected action">
                      <Textarea value={correction.expectedAction} onChange={(event) => setCorrection({ ...correction, expectedAction: event.target.value })} />
                    </Field>
                    {errorFor('correction')}
                  </div>
                  <div className="border-t border-line px-5 py-4">
                    <Button disabled={busy || !(correction.field || correction.documentId) || !correction.reason.trim()} onClick={sendCorrection}>Send correction</Button>
                  </div>
                </section>
              ) : null}

              {underReview ? (
                <section id="case-confirm" aria-label="Confirm inputs" className="scroll-mt-4 rounded-xl border border-line bg-surface">
                  <div className="border-b border-line px-5 py-4">
                    <h3 className="text-xl font-semibold text-ink">Confirm an input</h3>
                    <p className="mt-1 text-sm text-ink-muted">Ranking uses only values you confirm against a verified document.</p>
                  </div>
                  <div className="space-y-4 px-5 py-4">
                    <div className="grid gap-4 sm:max-[1099px]:grid-cols-2">
                      <Field id="confirm-field" label="Field">
                        <Select value={confirmed.field} onChange={(event) => setConfirmed({ ...confirmed, field: event.target.value })}>
                          <option value="">Select field</option>
                          {withCurrent(review.allowedConfirmedInputFields, confirmed.field).map((field) => <option key={field} value={field}>{fieldLabel(field)}</option>)}
                        </Select>
                      </Field>
                      <Field id="confirm-value" label="Value">
                        <Input value={confirmed.value} onChange={(event) => setConfirmed({ ...confirmed, value: event.target.value })} />
                      </Field>
                      <Field id="confirm-source" label="Verified source document">
                        <Select value={confirmed.sourceDocumentId} onChange={(event) => setConfirmed({ ...confirmed, sourceDocumentId: event.target.value })}>
                          <option value="">Select document</option>
                          {currentDocuments.filter((item) => item.verificationStatus === 'VERIFIED_BY_OFFICER').map((item) => <option key={item.id} value={item.id}>{documentLabel(item.type)} (version {item.version})</option>)}
                        </Select>
                      </Field>
                      <Field id="confirm-ocr" label="Reason for OCR correction, if applicable">
                        <Input value={confirmed.ocrOverrideReason} onChange={(event) => setConfirmed({ ...confirmed, ocrOverrideReason: event.target.value })} />
                      </Field>
                    </div>
                    {errorFor('confirm')}
                    <Button variant="secondary" disabled={busy || !confirmed.field || !confirmed.value || !confirmed.sourceDocumentId} onClick={saveConfirmedInput}>Save confirmed inputs</Button>
                    {(review.review.confirmedInputs || []).length ? (
                      <Table caption="Confirmed inputs">
                        <thead><tr><Th>Field</Th><Th>Value</Th><Th>Source</Th></tr></thead>
                        <tbody>
                          {review.review.confirmedInputs.map((item) => {
                            const source = review.documents.find((document) => document.id === item.sourceDocumentId);
                            return (
                              <tr key={item.field}>
                                <Td>{fieldLabel(item.field)}</Td>
                                <Td>{String(item.value)}</Td>
                                <Td>{source ? documentLabel(source.type) : item.sourceDocumentId} (version {item.sourceDocumentVersion})</Td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </Table>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {underReview ? (
                <section id="case-decision" aria-label="Scrutiny decision" className="scroll-mt-4 rounded-xl border border-line bg-surface">
                  <div className="border-b border-line px-5 py-4">
                    <h3 className="text-xl font-semibold text-ink">Scrutiny decision</h3>
                    <p className="mt-1 text-sm text-ink-muted">Your reason is recorded with the decision. Approval is not a scholarship award.</p>
                  </div>
                  <div className="space-y-4 px-5 py-4">
                    <Field id="decision-reason" label="Reason for the decision">
                      <Textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} />
                    </Field>
                    {errorFor('decision')}
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={busy || !decisionReason.trim()} onClick={() => setDeciding('APPROVED')}>Approve scrutiny</Button>
                      <Button variant="danger" disabled={busy || !decisionReason.trim()} onClick={() => setDeciding('REJECTED')}>Reject with reason</Button>
                    </div>
                  </div>
                </section>
              ) : null}

              {review.cycleId ? (
                <CaseSection id="case-merit" title="Merit preview">
                  <div className="space-y-3">
                    <p className="text-sm text-ink-muted">An illustrative ranking of this cycle&apos;s scrutiny-approved applications. It is not an award.</p>
                    <Button variant="secondary" disabled={busy} onClick={() => act(async () => setMerit(await api.merit(review.cycleId)), false, 'merit')}>Generate illustrative preview</Button>
                    {errorFor('merit')}
                    {merit ? (
                      <>
                        <p className="text-sm font-medium text-ink">{merit.label}</p>
                        <Table caption="Ranked applications" hideCaption>
                          <thead><tr><Th numeric>Rank</Th><Th>Application</Th><Th>Tie-break</Th></tr></thead>
                          <tbody>
                            {merit.ranked.map((item) => (
                              <tr key={item.applicationId}>
                                <Td numeric>{item.rank}</Td>
                                <Td className="font-mono">{item.applicationId}</Td>
                                <Td className="text-ink-muted">{item.tieReason || '—'}</Td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                        <h4 className="font-semibold text-ink">Excluded</h4>
                        {merit.excluded.length ? (
                          <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                            {merit.excluded.map((item) => <li key={item.applicationId}><span className="font-mono">{item.applicationId}</span>: {item.reason}</li>)}
                          </ul>
                        ) : <p className="text-sm text-ink-muted">None.</p>}
                      </>
                    ) : null}
                  </div>
                </CaseSection>
              ) : null}
              </div>
              </div>
            </motion.section>
          )}
        </div>
      </div>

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
                const { id, note } = resolving;
                setResolving(null);
                act(() => api.resolve(id, review.revision, note), false, 'resolve');
              }}
            >
              Resolve correction
            </Button>
          </>
        )}
      >
        <Field id="resolution-note" label="Resolution note">
          <Textarea value={resolving?.note ?? ''} onChange={(event) => setResolving((current) => ({ ...current, note: event.target.value }))} />
        </Field>
      </Dialog>

      <Dialog
        open={Boolean(deciding)}
        onClose={() => setDeciding(null)}
        title={deciding === 'APPROVED' ? 'Approve scrutiny for this application?' : 'Reject this application?'}
        description={deciding === 'APPROVED'
          ? 'The applicant will see that scrutiny is complete. This is not a scholarship award.'
          : 'The applicant will see that the application was not approved. Your reason is recorded.'}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setDeciding(null)}>Cancel</Button>
            <Button
              variant={deciding === 'REJECTED' ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() => {
                const decision = deciding;
                setDeciding(null);
                act(() => api.decide(selectedId, review.revision, decision, decisionReason), false, 'decision');
              }}
            >
              {deciding === 'APPROVED' ? 'Yes, approve scrutiny' : 'Yes, reject'}
            </Button>
          </>
        )}
      >
        <p className="text-sm text-ink"><span className="font-medium">Reason:</span> {decisionReason}</p>
      </Dialog>
    </div>
  );
}

/** A failed action's message, shown next to the action (textContent is the message only). */
function ActionError({ message }) {
  return (
    <div className="flex gap-2 rounded-lg border border-error-line bg-error-subtle px-3 py-2 text-sm text-ink">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-error" />
      <p role="alert">{message}</p>
    </div>
  );
}

function CaseSection({ id, title, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-3">
      <h3 id={`${id}-title`} className="text-xl font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}
