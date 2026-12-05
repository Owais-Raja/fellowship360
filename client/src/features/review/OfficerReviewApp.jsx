import { useCallback, useEffect, useState } from 'react';

const emptyCorrection = { field: '', documentId: '', reason: '', expectedAction: '', aiProvenance: null };
const inputStyle = { display: 'block', width: '100%', margin: '0.35rem 0 0.75rem', padding: '0.45rem' };
const buttonStyle = { marginRight: '0.5rem', marginBottom: '0.5rem' };

export function OfficerReviewApp({ api, EvidencePanel, AiAnalysisPanel }) {
  const [queue, setQueue] = useState([]);
  const [filters, setFilters] = useState({ schemeCode: '', status: '' });
  const [selectedId, setSelectedId] = useState(null);
  const [review, setReview] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [correction, setCorrection] = useState(emptyCorrection);
  const [verification, setVerification] = useState({});
  const [confirmed, setConfirmed] = useState({ field: '', value: '', sourceDocumentId: '', ocrOverrideReason: '' });
  const [decisionReason, setDecisionReason] = useState('');
  const [merit, setMerit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadQueue = useCallback(async () => setQueue(await api.queue(filters)), [api, filters]);
  const loadReview = useCallback(async (applicationId) => setReview(await api.review(applicationId)), [api]);
  useEffect(() => { loadQueue().catch((failure) => setError(failure.message)); }, [loadQueue]);
  useEffect(() => {
    if (!selectedId) return;
    setReview(null);
    setAnalysis(null);
    setMerit(null);
    loadReview(selectedId).catch((failure) => setError(failure.message));
  }, [selectedId, loadReview]);

  async function act(work, keepAnalysis = false) {
    setBusy(true);
    setError('');
    try {
      await work();
      if (!keepAnalysis) setAnalysis(null);
      if (selectedId) await loadReview(selectedId);
      await loadQueue();
    } catch (failure) {
      if (failure.status === 409) {
        setAnalysis(null);
        setCorrection(emptyCorrection);
        if (selectedId) await loadReview(selectedId).catch(() => {});
      }
      setError(failure.status === 409 ? `${failure.message} Refresh and re-analyse before using an AI draft.` : failure.message);
    } finally {
      setBusy(false);
    }
  }

  function populateDraft(draft) {
    const target = draft.target || {};
    const current = review.documents.find((document) => document.id === target.documentId && document.isCurrent);
    setCorrection({
      field: target.field || '', documentId: target.documentId || '',
      reason: draft.message || '', expectedAction: '',
      documentVersion: current?.version,
      aiProvenance: { analysisId: analysis.analysisId, sourceFingerprint: analysis.sourceFingerprint }
    });
  }

  function sendCorrection() {
    const target = {
      ...(correction.field ? { field: correction.field.trim() } : {}),
      ...(correction.documentId ? {
        documentId: correction.documentId, documentVersion: correction.documentVersion
      } : {})
    };
    const item = { target, reason: correction.reason, expectedAction: correction.expectedAction };
    if (correction.aiProvenance) item.aiProvenance = correction.aiProvenance;
    return act(async () => {
      await api.deficiency(selectedId, review.revision, [item]);
      setCorrection(emptyCorrection);
      setAnalysis(null);
    });
  }

  return <main style={{ maxWidth: 1000, margin: '0 auto', padding: '1rem' }}>
    <h1>Officer review</h1>
    <p>Demo configuration — official notification prevails. AI suggestions are advisory.</p>
    {error && <p role="alert" style={{ color: '#a21d1d' }}>{error}</p>}
    <section aria-label="Review queue">
      <h2>Queue</h2>
      <label>Scheme
        <select value={filters.schemeCode} onChange={(event) => setFilters({ ...filters, schemeCode: event.target.value })}>
          <option value="">All</option><option value="NFST">NFST</option><option value="NOS">NOS</option>
        </select>
      </label>{' '}
      <label>Status
        <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
          <option value="">All</option>
          {['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'APPROVED', 'REJECTED'].map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
      {queue.length ? <ul>{queue.map((item) => <li key={item.id}>
        <button type="button" onClick={() => setSelectedId(item.id)}>{item.id}</button> — {item.schemeCode} · {item.status} · revision {item.revision}
      </li>)}</ul> : <p>No applications in this queue.</p>}
    </section>

    {review && selectedId && <section aria-label="Review workspace">
      <h2>{review.applicationId} · {review.status}</h2>
      <p>Revision {review.revision}; scheme {review.schemeCode} version {review.schemeVersion}</p>
      {['SUBMITTED', 'RESUBMITTED'].includes(review.status) && <button disabled={busy} type="button" onClick={() => act(() => api.start(selectedId, review.revision))}>Start review</button>}
      {review.status === 'UNDER_REVIEW' && <button disabled={busy} type="button" onClick={() => {
        setAnalysis(null);
        act(async () => setAnalysis(await api.analyse(selectedId, review.revision)), true);
      }}>Analyse application</button>}

      <h3>Documents and evidence</h3>
      {review.documents.map((document) => <article key={`${document.id}-${document.version}`}>
        <h4>{document.type} · version {document.version}{document.isCurrent ? ' (current)' : ' (historical)'}</h4>
        <p>Verification: {document.verificationStatus}</p>
        {EvidencePanel ? <EvidencePanel document={document} /> : <pre>{JSON.stringify(document.extraction || {}, null, 2)}</pre>}
        {review.status === 'UNDER_REVIEW' && document.isCurrent && <div>
          <label>Method<input style={inputStyle} value={verification[document.id]?.method || ''} onChange={(event) => setVerification({ ...verification, [document.id]: { ...verification[document.id], method: event.target.value } })} placeholder="Actual review method" /></label>
          <label>Reason<input style={inputStyle} value={verification[document.id]?.reason || ''} onChange={(event) => setVerification({ ...verification, [document.id]: { ...verification[document.id], reason: event.target.value } })} /></label>
          {['VERIFIED_BY_OFFICER', 'NEEDS_CORRECTION'].map((status) => <button key={status} style={buttonStyle} disabled={busy} type="button" onClick={() => act(() => api.verify(document.id, { documentVersion: document.version, status, ...verification[document.id] }))}>{status === 'VERIFIED_BY_OFFICER' ? 'Verify current version' : 'Flag for correction'}</button>)}
        </div>}
      </article>)}

      {analysis && <section aria-label="AI analysis">
        <h3>AI analysis — advisory</h3>
        {AiAnalysisPanel ? <AiAnalysisPanel analysis={analysis} /> : <><p>{analysis.summary}</p>
          <ul>{(analysis.findings || []).map((item, index) => <li key={index}>{item.message} · Evidence: {(item.evidenceIds || []).join(', ') || 'None cited'}</li>)}</ul>
          <ul>{(analysis.limitations || []).map((item, index) => <li key={index}>{item}</li>)}</ul></>}
        <h4>Draft corrections</h4>
        {(analysis.correctionDrafts || []).map((draft, index) => <div key={index}>
          <p>{draft.message}</p><small>Evidence: {(draft.evidenceIds || []).join(', ') || 'None cited'}</small>{' '}
          <button disabled={analysis.isStale} type="button" onClick={() => populateDraft(draft)}>Use draft</button>
        </div>)}
      </section>}

      {review.status === 'UNDER_REVIEW' && <section aria-label="Request correction">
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
        <button disabled={busy || !(correction.field || correction.documentId) || !correction.reason.trim() || !correction.expectedAction.trim()} type="button" onClick={sendCorrection}>Send correction</button>
      </section>}

      <h3>Deficiencies</h3>
      {review.deficiencies.length ? <ul>{review.deficiencies.map((item) => <li key={item.id}>
        {item.status}: {item.reason} — {item.expectedAction}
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
