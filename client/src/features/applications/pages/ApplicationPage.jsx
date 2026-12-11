import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Collapse } from '../../../components/motion/index.js';
import { EASE, dur } from '../../../lib/motion.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { JourneyTracker } from '../../../components/ui/JourneyTracker.jsx';
import { BackLink, PageHeader } from '../../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../../components/ui/StateViews.jsx';
import { buttonStyles } from '../../../components/ui/styles.js';
import { canRunAiCheck, deriveAiCheckState } from '../aiCheck.js';
import { DeleteApplication } from '../components/DeleteApplication.jsx';
import { CheckMyApplicationPanel } from '../components/CheckMyApplicationPanel.jsx';
import { DeclaredDataForm } from '../components/DeclaredDataForm.jsx';
import { DocumentsSection } from '../components/DocumentsSection.jsx';
import { FixChecklist } from '../components/FixChecklist.jsx';
import { NextActionCard } from '../components/NextActionCard.jsx';
import { SentApplication } from '../components/SentApplication.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { StepTabs } from '../components/StepTabs.jsx';
import { SubmissionPanel } from '../components/SubmissionPanel.jsx';
import { Timeline } from '../components/Timeline.jsx';
import { STEPS, daysLeftText, deadlineOf, nextAction, readTabFromParam, stepFromParam, stepNotes } from '../applicantModel.js';
import { buildDeclaredPatch, dirtyPaths, fieldErrorsFromServer, formatDateTime } from '../fields.js';
import { useAiCheck, useApplication, useDeleteApplication, useOpenSchemes, useResubmitApplication, useRunAiCheck, useSaveApplication, useSchemeNames, useSubmitApplication } from '../hooks.js';
import { JOURNEY_STAGES, applicationTitle, stageForStatus } from '../journey.js';
import { formatDay } from '../../../lib/format.js';
import { useUnsavedChangesWarning } from '../useUnsavedChangesWarning.js';

/** A step's content rises in 8px when the step changes. Enter-only, so nothing waits on an exit. */
function StepMotion({ children, className = 'space-y-3' }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: dur.base, ease: EASE }} className={className}>
      {children}
    </motion.div>
  );
}

const withParam = (params, name, value) => {
  const next = new URLSearchParams(params);
  next.delete('step');
  next.delete('tab');
  next.set(name, value);
  return `?${next.toString()}`;
};

export function ApplicationPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const query = useApplication(id);
  const save = useSaveApplication(id);
  const respond = useSaveApplication(id);
  const submit = useSubmitApplication(id);
  const resubmit = useResubmitApplication(id);
  const remove = useDeleteApplication(id);
  const [edits, setEdits] = useState({});
  const [clientErrors, setClientErrors] = useState({});
  const [savedAt, setSavedAt] = useState(null);

  const schemeName = useSchemeNames();
  const schemes = useOpenSchemes();
  const application = query.data;
  const dirty = application ? dirtyPaths(edits, application.declaredData).length > 0 : false;
  useUnsavedChangesWarning(dirty);

  const draft = application?.status === 'DRAFT';
  const correcting = application?.status === 'NEEDS_CORRECTION';
  const editable = draft || correcting;
  // A draft opens on its first step; a correction opens on the checklist; a sent application opens on its summary.
  const step = editable ? (stepFromParam(params.get('step')) ?? (draft ? 'details' : null)) : null;
  const readTab = readTabFromParam(params.get('tab'));

  // The optional check sits before Submit in a draft, and under the checklist during a correction.
  const checkVisible = (step === 'submit' || correcting) && canRunAiCheck(application);
  const aiCheck = useAiCheck(id, { enabled: checkVisible });
  const runCheck = useRunAiCheck(id);

  // A link to "#field-…" or "#document-…" (from the checklist, a correction or a finding) opens the step that
  // shows it, then scrolls there and moves focus, also when the same link is used twice.
  useEffect(() => {
    if (!location.hash) return;
    const element = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!element) return;
    element.scrollIntoView?.({ block: 'center' });
    element.focus?.();
  }, [location.hash, location.key, step, application?.status]);

  if (query.isPending) return <div><LoadingState label="Loading application…" /></div>;
  if (query.isError) {
    const missing = [403, 404].includes(query.error?.status);
    return (
      <div className="space-y-4">
        <BackLink to="/applications">My applications</BackLink>
        {missing ? (
          <EmptyState title="Application not found"><p>It does not exist or it belongs to another account.</p></EmptyState>
        ) : (
          <ErrorState title="The application could not be loaded" error={query.error} onRetry={() => query.refetch()} />
        )}
      </div>
    );
  }

  const uploadEnabled = editable;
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

  // Plain links to a field or a document (from the AI check) open the right step instead of jumping to nowhere.
  const onLinkClick = (event) => {
    const anchor = event.target.closest?.('a[href^="#field-"], a[href^="#document-"]');
    if (!anchor) return;
    event.preventDefault();
    const hash = anchor.getAttribute('href');
    navigate({ search: hash.startsWith('#field-') ? '?step=details' : '?step=documents', hash });
  };

  // A failed run only describes the revision it was started for; after a reload or save it no longer applies.
  const runError = runCheck.variables?.expectedRevision === application.revision ? runCheck.error : null;
  const report = aiCheck.data ?? null;
  const checkState = deriveAiCheckState({ report, isRunning: runCheck.isPending, error: runError });

  const { title, meta } = applicationTitle(application, schemeName);
  const deadline = editable ? deadlineOf(application, schemes.data) : null;
  const journey = stageForStatus(application.status);
  const action = draft ? nextAction(application) : null;
  const notes = stepNotes(application);
  const stepList = correcting ? STEPS.filter((item) => item.id !== 'submit') : STEPS;
  const stepHref = (stepId) => withParam(params, 'step', stepId);
  // The green "Submitted" banner belongs to a first submission only; a resubmission says "Your corrections were sent" instead.
  const justSent = submit.isSuccess;

  const metaParts = [
    meta,
    deadline ? `closes ${formatDay(deadline.closesOn)} (${daysLeftText(deadline.days)})` : null,
    draft ? `Last saved ${formatDay(application.updatedAt)}` : (application.submittedAt ? `Submitted ${formatDay(application.submittedAt)}` : null)
  ].filter(Boolean);

  const check = checkVisible ? (
    <CheckMyApplicationPanel application={application} report={report} state={checkState} error={runError}
      loadError={aiCheck.error} dirty={dirty}
      onRun={() => runCheck.mutate({ expectedRevision: application.revision })}
      onReload={() => { runCheck.reset(); query.refetch(); aiCheck.refetch(); }} />
  ) : null;

  return (
    <div className="space-y-6" onClickCapture={onLinkClick}>
      <div data-tour="app-header">
      <PageHeader
        back={{ to: '/applications', label: 'My applications' }}
        title={title}
        status={<StatusBadge status={application.status} audience="APPLICANT" />}
        meta={metaParts.join(' · ')}
      />
      </div>

      <div data-tour="journey" className="rounded-xl border border-line bg-surface px-5 py-4">
        <JourneyTracker steps={JOURNEY_STAGES} current={journey.index} action={journey.action} outcome={journey.outcome} note={journey.note} label="Where this application is" />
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
          <Alert tone="error">Your note was not saved: {respond.error.status === 409 ? 'the application changed; reload and try again.' : respond.error.message}</Alert>
        ) : null}
      </Collapse>

      {draft && action ? (
        <NextActionCard title={action.title} text={action.text} tone={action.tone}>
          <Link to={withParam(params, 'step', action.step)} className={buttonStyles({ variant: 'primary', size: 'lg' })}>{action.button}</Link>
        </NextActionCard>
      ) : null}

      {correcting ? (
        <FixChecklist
          application={application} dirty={dirty} onRespond={onRespond} responding={respond.isPending}
          onSend={() => resubmit.mutate({ expectedRevision: application.revision })} sending={resubmit.isPending} error={resubmit.error}
        />
      ) : null}

      {correcting ? check : null}

      {editable ? (
        <div data-tour="step-tabs"><StepTabs steps={stepList} active={step} notes={notes} hrefFor={stepHref} /></div>
      ) : null}

      {editable ? (
        <div data-tour="step-content" className="min-w-0 space-y-6">
          {step === 'details' ? (
            <StepMotion>
              {application.status === 'DRAFT' ? (
                <Alert tone="info" compact>
                  Category, date of birth, family income and highest qualification start from <Link to="/account" className="font-medium underline">My profile</Link>. Check them and change anything that is wrong for this application.
                </Alert>
              ) : null}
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
                    {application.editableFields.length > 0 ? <Link to={stepHref('documents')} className="ml-auto text-sm font-medium text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover">Next: documents</Link> : null}
                  </>
                )}
              />
            </StepMotion>
          ) : null}
          {step === 'documents' ? (
            <StepMotion className="space-y-6">
              <DocumentsSection
                application={application}
                edits={edits}
                uploadEnabled={uploadEnabled}
                footer={(
                  <>
                    <span>{correcting ? 'Only the documents the officer asked about can be replaced while corrections are open.' : 'A replacement is saved as a new version. Earlier versions are kept.'}</span>
                    {draft ? <Link to={stepHref('submit')} className="text-sm font-medium text-primary underline decoration-1 underline-offset-4 hover:text-primary-hover">Next: review and submit</Link> : null}
                  </>
                )}
              />
            </StepMotion>
          ) : null}
          {step === 'submit' && draft ? (
            <StepMotion>
              <SubmissionPanel application={application} dirty={dirty} mutation={submit}
                onConfirm={() => submit.mutate({ expectedRevision: application.revision })} check={check} />
            </StepMotion>
          ) : null}
          <details className="rounded-xl border border-line bg-surface px-5 py-4">
            <summary className="cursor-pointer text-base font-semibold text-ink">History of this application</summary>
            <div className="mt-3"><Timeline entries={application.timeline} audience="APPLICANT" /></div>
          </details>
        </div>
      ) : (
        <SentApplication application={application} tab={readTab} hrefFor={(tab) => withParam(params, 'tab', tab)} justSent={justSent} />
      )}

      <DeleteApplication application={application} mutation={remove} onDeleted={() => navigate('/applications', { state: { deleted: true } })} />
    </div>
  );
}
