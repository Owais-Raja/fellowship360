import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { deriveAiPanelState } from '../ai/panelContract.js';

const emptyCorrection = { field: '', documentId: '', reason: '', expectedAction: '', aiProvenance: null };
const inputStyle = { display: 'block', width: '100%', margin: '0.35rem 0 0.75rem', padding: '0.45rem' };
const buttonStyle = { marginRight: '0.5rem', marginBottom: '0.5rem' };
const schemeCodes = ['NFST', 'NOS'];
const reviewStatuses = ['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'APPROVED', 'REJECTED'];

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
  const [correction, setCorrection] = useState(emptyCorrection);
  const [verification, setVerification] = useState({});
  const [confirmed, setConfirmed] = useState({ field: '', value: '', sourceDocumentId: '', ocrOverrideReason: '' });
  const [decisionReason, setDecisionReason] = useState('');
  const [merit, setMerit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const correctionSectionRef = useRef(null);
  const docRefs = useRef({});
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
    setQueue([]);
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

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setReview(null);
    setError(''); // an error from the previous case must not stay on screen for this one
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
  }, [selectedId, loadReview, api]);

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

  async function act(work, keepAnalysis = false) {
    const actionCaseId = selectedId;
    setBusy(true);
    setError('');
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

  async function triggerExtraction(document) {
    if (typeof api.extract !== 'function') return;
    setRetryingDocs((prev) => ({ ...prev, [document.id]: true }));
    setError('');
    try {
      await api.extract(document.id, { documentVersion: document.version });
      if (typeof api.getExtraction === 'function') {
        const latest = await api.getExtraction(document.id);
        setExtractions((prev) => ({ ...prev, [document.id]: latest }));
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
    });
  }

  return <main style={{ maxWidth: 1000, margin: '0 auto', padding: '1rem' }}>
    <h1>Officer review</h1>
    <p>Demo configuration — official notification prevails. AI suggestions are advisory.</p>
    {error && <p role="alert" style={{ color: '#a21d1d' }}>{error}</p>}
    <section aria-label="Review queue">
      <h2>Queue</h2>
      <label>Scheme
        <select value={schemeCode} onChange={(event) => setFilter('schemeCode', event.target.value)}>
          <option value="">All</option><option value="NFST">NFST</option><option value="NOS">NOS</option>
        </select>
      </label>{' '}
      <label>Status
        <select value={status} onChange={(event) => setFilter('status', event.target.value)}>
          <option value="">All</option>
          {reviewStatuses.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      {queueLoading ? <p role="status">Loading queue…</p> : queue.length ? <ul>{queue.map((item) => <li key={item.id}>
        <button disabled={busy} type="button" onClick={() => setSelectedId(item.id)}>{item.id}</button> — {item.schemeCode} · {item.status} · revision {item.revision}
      </li>)}</ul> : <p>No applications in this queue.</p>}
    </section>

    {review && selectedId && <section aria-label="Review workspace">
      <h2>{review.applicationId} · {review.status}</h2>
      <p>Revision {review.revision}; scheme {review.schemeCode} version {review.schemeVersion}</p>
      {['SUBMITTED', 'RESUBMITTED'].includes(review.status) && <button disabled={busy} type="button" onClick={() => act(() => api.start(selectedId, review.revision))}>Start review</button>}
      {!AiAnalysisPanel && review.status === 'UNDER_REVIEW' && <button disabled={busy || aiRunning} type="button" onClick={runAnalysis}>Analyse application</button>}

      <h3>Documents and evidence</h3>
      {review.documents.map((document) => <article
        key={`${document.id}-${document.version}`}
        ref={(el) => { if (document.isCurrent && el) docRefs.current[document.id] = el; }}
      >
        <h4>{document.type} · version {document.version}{document.isCurrent ? ' (current)' : ' (historical)'}</h4>
        <p>Verification: {document.verificationStatus}</p>
        {EvidencePanel ? (
          <EvidencePanel
            document={document}
            extraction={document.isCurrent ? (extractions[document.id] ?? document.extraction ?? null) : null}
            declared={declaredForDocument(review.declared, document, review.schemeCode)}
            onRetry={api.extract && document.isCurrent ? () => triggerExtraction(document) : undefined}
            retrying={Boolean(retryingDocs[document.id])}
          />
        ) : <pre>{JSON.stringify(document.extraction || {}, null, 2)}</pre>}
        {review.status === 'UNDER_REVIEW' && document.isCurrent && <div>
          <label>Method<input style={inputStyle} value={verification[document.id]?.method || ''} onChange={(event) => setVerification({ ...verification, [document.id]: { ...verification[document.id], method: event.target.value } })} placeholder="Actual review method" /></label>
          <label>Reason<input style={inputStyle} value={verification[document.id]?.reason || ''} onChange={(event) => setVerification({ ...verification, [document.id]: { ...verification[document.id], reason: event.target.value } })} /></label>
          {['VERIFIED_BY_OFFICER', 'NEEDS_CORRECTION'].map((status) => <button key={status} style={buttonStyle} disabled={busy} type="button" onClick={() => act(() => api.verify(document.id, { documentVersion: document.version, status, ...verification[document.id] }))}>{status === 'VERIFIED_BY_OFFICER' ? 'Verify current version' : 'Flag for correction'}</button>)}
        </div>}
      </article>)}

      {AiAnalysisPanel ? (
        <section aria-label="AI analysis">
          <AiAnalysisPanel
            report={analysis}
            state={deriveAiPanelState({ report: analysis, isRunning: aiRunning, error: aiError })}
            error={aiError}
            audience="OFFICER"
            onRun={review.status === 'UNDER_REVIEW' ? runAnalysis : undefined}
            onRetry={review.status === 'UNDER_REVIEW' ? runAnalysis : undefined}
            onUseDraft={populateDraft}
            onOpenTarget={handleOpenTarget}
          />
        </section>
      ) : (analysis && <section aria-label="AI analysis">
        <h3>AI analysis — advisory</h3>
        <p>{analysis.summary}</p>
        <ul>{(analysis.findings || []).map((item, index) => <li key={index}>{item.message} · Evidence: {(item.evidenceIds || []).join(', ') || 'None cited'}</li>)}</ul>
        <ul>{(analysis.limitations || []).map((item, index) => <li key={index}>{item}</li>)}</ul>
        <h4>Draft corrections</h4>
        {(analysis.correctionDrafts || []).map((draft, index) => <div key={index}>
          <p>{draft.message}</p><small>Evidence: {(draft.evidenceIds || []).join(', ') || 'None cited'}</small>{' '}
          <button disabled={analysis.isStale} type="button" onClick={() => populateDraft(draft)}>Use draft</button>
        </div>)}
      </section>)}

      {review.status === 'UNDER_REVIEW' && <section ref={correctionSectionRef} aria-label="Request correction">
        <h3>Request correction</h3>
        {correction.aiProvenance && <p>AI draft loaded. Inspect and edit before sending.</p>}
        <label>Field target<input style={inputStyle} list="review-field-targets" value={correction.field} onChange={(event) => setCorrection({ ...correction, field: event.target.value })} placeholder="e.g. academics.pgPercent" /></label>
        <datalist id="review-field-targets">{(review.allowedFieldTargets || []).map((field) => <option key={field} value={field} />)}</datalist>
        <label>Document target<select style={inputStyle} value={correction.documentId} onChange={(event) => {
          const document = review.documents.find((item) => item.id === event.target.value && item.isCurrent);
          setCorrection({ ...correction, documentId: event.target.value, documentVersion: document?.version });
        }}><option value="">Select current document</option>{review.documents.filter((item) => item.isCurrent).map((item) => <option key={item.id} value={item.id}>{item.type} v{item.version}</option>)}</select></label>
        <label>Reason<textarea style={inputStyle} value={correction.reason} onChange={(event) => setCorrection({ ...correction, reason: event.target.value })} /></label>
        <label>Expected action<textarea style={inputStyle} value={correction.expectedAction} onChange={(event) => setCorrection({ ...correction, expectedAction: event.target.value })} /></label>
        <button disabled={busy || !(correction.field || correction.documentId) || !correction.reason.trim()} type="button" onClick={sendCorrection}>Send correction</button>
      </section>}

      <h3>Deficiencies</h3>
      {review.deficiencies.length ? <ul>{review.deficiencies.map((item) => <li key={item.id}>
        {item.status}: {item.reason}{item.expectedAction ? ` — ${item.expectedAction}` : ''}
        {item.status === 'RESPONDED' && review.status === 'UNDER_REVIEW' && <button disabled={busy} type="button" onClick={() => {
          const resolutionNote = window.prompt('Resolution note after checking the response and replacement');
          if (resolutionNote?.trim()) act(() => api.resolve(item.id, review.revision, resolutionNote));
        }}>Resolve after re-review</button>}
      </li>)}</ul> : <p>No deficiencies.</p>}

      {review.status === 'UNDER_REVIEW' && <section aria-label="Confirm inputs">
        <h3>Confirm an input</h3>
        <label>Field<input style={inputStyle} list="review-confirmed-fields" value={confirmed.field} onChange={(event) => setConfirmed({ ...confirmed, field: event.target.value })} placeholder="e.g. academics.pgPercent" /></label>
        <datalist id="review-confirmed-fields">{(review.allowedConfirmedInputFields || []).map((field) => <option key={field} value={field} />)}</datalist>
        <label>Value<input style={inputStyle} value={confirmed.value} onChange={(event) => setConfirmed({ ...confirmed, value: event.target.value })} /></label>
        <label>Verified source document<select style={inputStyle} value={confirmed.sourceDocumentId} onChange={(event) => setConfirmed({ ...confirmed, sourceDocumentId: event.target.value })}>
          <option value="">Select document</option>{review.documents.filter((item) => item.isCurrent && item.verificationStatus === 'VERIFIED_BY_OFFICER').map((item) => <option key={item.id} value={item.id}>{item.type} v{item.version}</option>)}
        </select></label>
        <label>Reason for OCR correction, if applicable<input style={inputStyle} value={confirmed.ocrOverrideReason} onChange={(event) => setConfirmed({ ...confirmed, ocrOverrideReason: event.target.value })} /></label>
        <button disabled={busy || !confirmed.field || !confirmed.value || !confirmed.sourceDocumentId} type="button" onClick={() => {
          const source = review.documents.find((item) => item.id === confirmed.sourceDocumentId && item.isCurrent);
          const numeric = Number(confirmed.value);
          const value = Number.isFinite(numeric) && confirmed.value.trim() !== '' ? numeric : confirmed.value;
          const existing = review.review.confirmedInputs || [];
          const updated = [...existing.filter((item) => item.field !== confirmed.field), { field: confirmed.field, value,
            sourceDocumentId: source.id, sourceDocumentVersion: source.version,
            ...(confirmed.ocrOverrideReason ? { ocrOverrideReason: confirmed.ocrOverrideReason } : {}) }];
          act(() => api.confirm(selectedId, review.revision, updated));
        }}>Save confirmed inputs</button>
        <ul>{(review.review.confirmedInputs || []).map((item) => <li key={item.field}>{item.field}: {String(item.value)} · {item.sourceDocumentId} v{item.sourceDocumentVersion}</li>)}</ul>
      </section>}

      {review.status === 'UNDER_REVIEW' && <section aria-label="Scrutiny decision">
        <h3>Scrutiny decision</h3>
        <label>Reason<textarea style={inputStyle} value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} /></label>
        {['APPROVED', 'REJECTED'].map((decision) => <button key={decision} disabled={busy || !decisionReason.trim()} type="button" onClick={() => act(() => api.decide(selectedId, review.revision, decision, decisionReason))}>{decision === 'APPROVED' ? 'Approve scrutiny' : 'Reject with reason'}</button>)}
      </section>}
      {review.cycleId && <section aria-label="Merit preview">
        <h3>Merit preview</h3><button disabled={busy} type="button" onClick={() => act(async () => setMerit(await api.merit(review.cycleId)))}>Generate illustrative preview</button>
        {merit && <><p>{merit.label}</p><ol>{merit.ranked.map((item) => <li key={item.applicationId}>Rank {item.rank}: {item.applicationId}{item.tieReason ? ` — ${item.tieReason}` : ''}</li>)}</ol>
          <h4>Excluded</h4><ul>{merit.excluded.map((item) => <li key={item.applicationId}>{item.applicationId}: {item.reason}</li>)}</ul></>}
      </section>}
    </section>}
  </main>;
}
