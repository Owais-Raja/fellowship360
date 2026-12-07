import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DemoPolicyBanner } from '../../schemes/components/DemoPolicyBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../schemes/components/StateViews.jsx';
import { canRunAiCheck, deriveAiCheckState } from '../aiCheck.js';
import { CheckMyApplicationPanel } from '../components/CheckMyApplicationPanel.jsx';
import { CorrectionsPanel } from '../components/CorrectionsPanel.jsx';
import { DeclaredDataForm } from '../components/DeclaredDataForm.jsx';
import { DocumentsSection } from '../components/DocumentsSection.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { SubmissionPanel } from '../components/SubmissionPanel.jsx';
import { Timeline } from '../components/Timeline.jsx';
import { STATUS_INFO, buildDeclaredPatch, dirtyPaths, fieldErrorsFromServer, formatDateTime } from '../fields.js';
import { useAiCheck, useApplication, useResubmitApplication, useRunAiCheck, useSaveApplication, useSubmitApplication } from '../hooks.js';
import { useUnsavedChangesWarning } from '../useUnsavedChangesWarning.js';

const STEPS = [
  { id: 'details', label: 'Your details' },
  { id: 'documents', label: 'Documents' },
  { id: 'submit', label: 'Review and submit' }
];

export function ApplicationPage() {
  const { id } = useParams();
  const query = useApplication(id);
  const save = useSaveApplication(id);
  const respond = useSaveApplication(id);
  const submit = useSubmitApplication(id);
  const resubmit = useResubmitApplication(id);
  const [edits, setEdits] = useState({});
  const [clientErrors, setClientErrors] = useState({});
  const [savedAt, setSavedAt] = useState(null);
  const [step, setStep] = useState('details');
  const [focusRequest, setFocusRequest] = useState(null);

  const application = query.data;
  const dirty = application ? dirtyPaths(edits, application.declaredData).length > 0 : false;
  useUnsavedChangesWarning(dirty);

  const checkVisible = step === 'submit' && canRunAiCheck(application);
  const aiCheck = useAiCheck(id, { enabled: checkVisible });
  const runCheck = useRunAiCheck(id);

  // Links to a field or document (corrections, checklist, AI findings) open the step that shows it.
  useEffect(() => {
    if (!focusRequest) return;
    const element = document.getElementById(focusRequest.id);
    element?.scrollIntoView?.({ block: 'center' });
    element?.focus?.();
  }, [focusRequest]);

  if (query.isPending) return <main className="mx-auto max-w-4xl p-4"><LoadingState label="Loading application…" /></main>;
  if (query.isError) {
    const missing = [403, 404].includes(query.error?.status);
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {missing ? (
          <EmptyState title="Application not found"><p>It does not exist or it belongs to another account.</p></EmptyState>
        ) : (
          <ErrorState title="The application could not be loaded" error={query.error} onRetry={() => query.refetch()} />
        )}
        <Link to="/applications" className="text-sm text-blue-700 underline">← My applications</Link>
      </main>
    );
  }

  const info = STATUS_INFO[application.status];
  const editable = application.editableFields.length > 0;
  const uploadEnabled = ['DRAFT', 'NEEDS_CORRECTION'].includes(application.status);
  const stale = save.error?.status === 409;

  const onChange = (path, value) => {
    setEdits((current) => ({ ...current, [path]: value }));
    setClientErrors((current) => ({ ...current, [path]: undefined }));
    setSavedAt(null);
  };

  const onSave = () => {
    const { declaredData, errors } = buildDeclaredPatch(edits, application.declaredData);
    if (Object.keys(errors).length > 0) {
      setClientErrors(errors);
      return;
    }
    save.mutate({ expectedRevision: application.revision, declaredData }, {
      onSuccess: (detail) => {
        setEdits({});
        setClientErrors({});
        setSavedAt(detail.updatedAt);
      },
      onError: (error) => setClientErrors(fieldErrorsFromServer(error.fields))
    });
  };

  const onRespond = (deficiencyId, note, done) => respond.mutate(
    { expectedRevision: application.revision, deficiencyResponses: [{ deficiencyId, responseNote: note }] },
    { onSuccess: done }
  );

  const statusWrite = application.status === 'NEEDS_CORRECTION' ? resubmit : submit;
  const correctionMode = application.status === 'NEEDS_CORRECTION';

  const onLinkClick = (event) => {
    const anchor = event.target.closest?.('a[href^="#field-"], a[href^="#document-"]');
    if (!anchor) return;
    event.preventDefault();
    const targetId = decodeURIComponent(anchor.getAttribute('href').slice(1));
    setStep(targetId.startsWith('field-') ? 'details' : 'documents');
    setFocusRequest({ id: targetId });
  };

  // A failed run only describes the revision it was started for; after a reload or save it no longer applies.
  const runError = runCheck.variables?.expectedRevision === application.revision ? runCheck.error : null;
  const report = aiCheck.data ?? null;
  const checkState = deriveAiCheckState({ report, isRunning: runCheck.isPending, error: runError });

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4" onClickCapture={onLinkClick}>
      <Link to="/applications" className="text-sm font-medium text-blue-700 underline">← My applications</Link>
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-900">{application.schemeCode} application</h1>
          <StatusBadge status={application.status} />
        </div>
        <p className="text-xs text-gray-600">
          Cycle {application.cycleId} · configuration {application.schemeVersion} · last saved {formatDateTime(application.updatedAt)}
        </p>
        <p className="text-sm text-gray-700">{info?.help}</p>
        <DemoPolicyBanner label={application.requirements?.demoLabel} />
      </header>

      {dirty ? (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          You have unsaved changes. Save them before leaving this page.
        </p>
      ) : null}
      {stale ? (
        <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p>This application changed since you opened it, so your changes were not saved. Your edits are kept: reload, check them and save again.</p>
          <button type="button" className="mt-2 rounded-md bg-red-700 px-3 py-1.5 text-white" onClick={() => { save.reset(); query.refetch(); }}>
            Reload latest version
          </button>
        </div>
      ) : null}
      {respond.error ? <p role="alert" className="text-sm text-red-700">Your note was not sent: {respond.error.status === 409 ? 'the application changed; reload and try again.' : respond.error.message}</p> : null}

      {correctionMode ? (
        <p className="rounded-md border border-amber-300 bg-white px-3 py-2 text-sm text-amber-950" data-testid="correction-mode">
          <strong>Correction mode:</strong> you can change only the items the officer asked about. Everything else stays as you submitted it.
        </p>
      ) : null}
      <CorrectionsPanel application={application} onRespond={onRespond} responding={respond.isPending} />

      <nav aria-label="Application steps">
        <ol className="flex flex-wrap gap-2">
          {STEPS.map((item, index) => (
            <li key={item.id}>
              <button type="button" aria-current={step === item.id ? 'step' : undefined} onClick={() => setStep(item.id)}
                className={`rounded-full border px-3 py-1 text-sm ${step === item.id ? 'border-blue-700 bg-blue-700 text-white' : 'border-gray-300 text-gray-800'}`}>
                {index + 1}. {item.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {step === 'details' ? (
        <div className="space-y-3">
          <DeclaredDataForm application={application} edits={edits} errors={clientErrors} onChange={onChange} onSave={onSave} saving={save.isPending} dirty={dirty} />
          {savedAt && !dirty ? <p role="status" className="text-sm text-green-800">Saved at {formatDateTime(savedAt)}.</p> : null}
          {save.error && !stale ? (
            <p role="alert" className="text-sm text-red-700">
              {save.error.status === 400 ? 'Not saved. Check the highlighted fields.' : `Not saved: ${save.error.message}`}
              {save.error.requestId ? ` (Reference: ${save.error.requestId})` : ''}
            </p>
          ) : null}
          {editable ? <button type="button" className="text-sm text-blue-700 underline" onClick={() => setStep('documents')}>Next: documents →</button> : null}
        </div>
      ) : null}
      {step === 'documents' ? <DocumentsSection application={application} uploadEnabled={uploadEnabled} /> : null}
      {checkVisible ? (
        <CheckMyApplicationPanel application={application} report={report} state={checkState} error={runError}
          loadError={aiCheck.error} dirty={dirty}
          onRun={() => runCheck.mutate({ expectedRevision: application.revision })}
          onReload={() => { runCheck.reset(); query.refetch(); aiCheck.refetch(); }} />
      ) : null}
      {step === 'submit' ? (
        <SubmissionPanel application={application} dirty={dirty} mutation={statusWrite}
          onConfirm={() => statusWrite.mutate({ expectedRevision: application.revision })} />
      ) : null}

      <Timeline entries={application.timeline} />
    </main>
  );
}
