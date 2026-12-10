import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Collapse } from '../../../components/motion/index.js';
import { ProgressBar } from '../../../components/ui/ProgressBar.jsx';
import { EASE, dur } from '../../../lib/motion.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { JourneyTracker } from '../../../components/ui/JourneyTracker.jsx';
import { BackLink, PageHeader } from '../../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/StateViews.jsx';
import { TaskList } from '../../../components/ui/TaskList.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { canRunAiCheck, deriveAiCheckState } from '../aiCheck.js';
import { CheckMyApplicationPanel } from '../components/CheckMyApplicationPanel.jsx';
import { CorrectionsPanel } from '../components/CorrectionsPanel.jsx';
import { DeclaredDataForm } from '../components/DeclaredDataForm.jsx';
import { DocumentsSection } from '../components/DocumentsSection.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { SubmissionPanel } from '../components/SubmissionPanel.jsx';
import { Timeline } from '../components/Timeline.jsx';
import { STATUS_INFO, buildDeclaredPatch, dirtyPaths, fieldErrorsFromServer, formatDateTime, missingItems } from '../fields.js';
import { useAiCheck, useApplication, useResubmitApplication, useRunAiCheck, useSaveApplication, useSchemeNames, useSubmitApplication } from '../hooks.js';
import { JOURNEY_STAGES, applicationTitle, stageForStatus } from '../journey.js';
import { formatDay } from '../../../lib/format.js';
import { useUnsavedChangesWarning } from '../useUnsavedChangesWarning.js';

const STEPS = [
  { id: 'details', label: 'Your details' },
  { id: 'documents', label: 'Documents' },
  { id: 'submit', label: 'Review and submit' }
];

const ACTIVE_CORRECTION = new Set(['OPEN', 'RESPONDED']);

/** Status of each step for the task list. Display only; the server decides what can be sent. */
function stepStatus(application) {
  const status = application.status;
  const missing = status === 'DRAFT' ? missingItems(application) : [];
  const missingFields = missing.filter((item) => item.key.startsWith('field:')).length;
  const documents = application.requirements?.documents ?? [];
  const uploaded = documents.filter((item) => item.documentId).length;
  const corrections = application.deficiencies.filter((item) => ACTIVE_CORRECTION.has(item.status));
  const fieldCorrection = corrections.some((item) => item.target?.field);
  const documentCorrection = corrections.some((item) => item.target?.documentId);
  const docsHint = `${uploaded} of ${documents.length} uploaded`;

  if (status === 'DRAFT') {
    return {
      details: missingFields > 0
        ? { tag: <Tag tone="info">Incomplete</Tag>, hint: `${missingFields} still to answer` }
        : { tag: <Tag tone="success">Completed</Tag> },
      documents: missing.length - missingFields > 0
        ? { tag: <Tag tone="info">Incomplete</Tag>, hint: docsHint }
        : { tag: <Tag tone="success">Completed</Tag>, hint: docsHint },
      submit: missing.length > 0
        ? { tag: <Tag tone="neutral">Cannot submit yet</Tag> }
        : { tag: <Tag tone="info">Ready to submit</Tag> }
    };
  }
  if (status === 'NEEDS_CORRECTION') {
    return {
      details: fieldCorrection ? { tag: <Tag tone="warning">Correction needed</Tag> } : { tag: <Tag tone="neutral">Locked</Tag> },
      documents: documentCorrection ? { tag: <Tag tone="warning">Correction needed</Tag>, hint: docsHint } : { tag: <Tag tone="neutral">Locked</Tag>, hint: docsHint },
      submit: { tag: <Tag tone="info">Resubmit</Tag> }
    };
  }
  return {
    details: { tag: <Tag tone="neutral">Sent</Tag> },
    documents: { tag: <Tag tone="neutral">Sent</Tag>, hint: docsHint },
    submit: { tag: <Tag tone="neutral">Sent</Tag> }
  };
}

/** A step's content rises in 8px when the step changes. Enter-only, so nothing waits on an exit. */
function StepMotion({ children, className = 'space-y-3' }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: dur.base, ease: EASE }} className={className}>
      {children}
    </motion.div>
  );
}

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

  const schemeName = useSchemeNames();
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

  if (query.isPending) return <div className="max-w-page"><LoadingState label="Loading application…" /></div>;
  if (query.isError) {
    const missing = [403, 404].includes(query.error?.status);
    return (
      <div className="max-w-page space-y-4">
        <BackLink to="/applications">My applications</BackLink>
        {missing ? (
          <EmptyState title="Application not found"><p>It does not exist or it belongs to another account.</p></EmptyState>
        ) : (
          <ErrorState title="The application could not be loaded" error={query.error} onRetry={() => query.refetch()} />
        )}
      </div>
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

  const { title, meta } = applicationTitle(application, schemeName);
  const journey = stageForStatus(application.status);
  const steps = stepStatus(application);
  const stepNumber = STEPS.findIndex((item) => item.id === step) + 1;

  return (
    <div className="max-w-page space-y-6" onClickCapture={onLinkClick}>
      <PageHeader
        back={{ to: '/applications', label: 'My applications' }}
        title={title}
        status={<StatusBadge status={application.status} />}
        meta={`${meta} · Last saved ${formatDay(application.updatedAt)}`}
      />

      <div className="space-y-4 rounded-xl border border-line bg-surface p-5">
        <JourneyTracker steps={JOURNEY_STAGES} current={journey.index} action={journey.action} outcome={journey.outcome} note={journey.note} />
        {info?.help ? (
          <p className="border-t border-line pt-3.5 text-sm text-ink">
            <span className="font-bold">What happens now: </span>{info.help}
          </p>
        ) : null}
      </div>

      <Collapse show={dirty}>
        <Alert tone="warning" role="status">You have unsaved changes. Save them before leaving this page.</Alert>
      </Collapse>
      <Collapse show={stale}>
        <Alert
          tone="error"
          title="Your changes were not saved"
          actions={<Button variant="secondary" size="sm" onClick={() => { save.reset(); query.refetch(); }}>Reload latest version</Button>}
        >
          This application changed since you opened it, so your changes were not saved. Your edits are kept: reload, check them and save again.
        </Alert>
      </Collapse>
      <Collapse show={Boolean(respond.error)}>
        {respond.error ? (
          <Alert tone="error">Your note was not sent: {respond.error.status === 409 ? 'the application changed; reload and try again.' : respond.error.message}</Alert>
        ) : null}
      </Collapse>

      <Collapse show={correctionMode} animateOnMount>
        <Alert tone="warning" title="Correction mode" data-testid="correction-mode">
          <p><span className="sr-only">Correction mode: </span>You can change only the items the officer asked about. Everything else stays as you submitted it.</p>
        </Alert>
      </Collapse>
      <CorrectionsPanel application={application} onRespond={onRespond} responding={respond.isPending} />

      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Application steps" className="lg:sticky lg:top-4">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-ink-muted">Your application</h2>
            <span className="text-sm tabular-nums text-ink-muted">Step {stepNumber} of {STEPS.length}</span>
          </div>
          <ProgressBar value={stepNumber / STEPS.length} label={`Step ${stepNumber} of ${STEPS.length}`} className="mb-3 h-1.5 bg-track" />
          <TaskList
            items={STEPS.map((item, index) => ({
              key: item.id,
              title: `${index + 1}. ${item.label}`,
              current: step === item.id,
              onSelect: () => setStep(item.id),
              hint: steps[item.id].hint,
              status: steps[item.id].tag
            }))}
          />
        </nav>

        <div className="min-w-0 space-y-6">
          {step === 'details' ? (
            <StepMotion>
              <DeclaredDataForm
                application={application} edits={edits} errors={clientErrors} onChange={onChange} onSave={onSave} saving={save.isPending} dirty={dirty}
                footer={(
                  <>
                    {savedAt && !dirty ? (
                      <motion.p
                        role="status"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, ease: EASE }}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-success-ink"
                      >
                        <Check aria-hidden="true" className="size-4" />Saved at {formatDateTime(savedAt)}.
                      </motion.p>
                    ) : null}
                    {save.error && !stale ? (
                      <p role="alert" className="text-sm font-medium text-error-ink">
                        {save.error.status === 400 ? 'Not saved. Check the highlighted fields.' : `Not saved: ${save.error.message}`}
                        {save.error.requestId ? ` (Reference: ${save.error.requestId})` : ''}
                      </p>
                    ) : null}
                    {editable ? <Button variant="tertiary" className="ml-auto" onClick={() => setStep('documents')}>Next: documents</Button> : null}
                  </>
                )}
              />
            </StepMotion>
          ) : null}
          {step === 'documents' ? (
            <StepMotion className="space-y-6">
              <DocumentsSection
                application={application}
                uploadEnabled={uploadEnabled}
                footer={uploadEnabled ? (
                  <>
                    <span>{correctionMode ? 'Only the documents the officer asked about can be replaced while corrections are open.' : 'A replacement becomes a new version; earlier versions are kept.'}</span>
                    <Button variant="tertiary" onClick={() => setStep('submit')}>Next: review and submit</Button>
                  </>
                ) : null}
              />
            </StepMotion>
          ) : null}
          {step === 'submit' ? (
            <StepMotion>
              <SubmissionPanel application={application} dirty={dirty} mutation={statusWrite}
                onConfirm={() => statusWrite.mutate({ expectedRevision: application.revision })} />
            </StepMotion>
          ) : null}
          {checkVisible ? (
            <CheckMyApplicationPanel application={application} report={report} state={checkState} error={runError}
              loadError={aiCheck.error} dirty={dirty}
              onRun={() => runCheck.mutate({ expectedRevision: application.revision })}
              onReload={() => { runCheck.reset(); query.refetch(); aiCheck.refetch(); }} />
          ) : null}

          <div className="border-t border-line pt-6">
            <Timeline entries={application.timeline} />
          </div>
        </div>
      </div>
    </div>
  );
}
