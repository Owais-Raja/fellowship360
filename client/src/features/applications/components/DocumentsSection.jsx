import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, CircleAlert, FileText, Upload } from 'lucide-react';
import { openDocumentInNewTab } from '../../../api/client.js';
import { Stagger, StaggerItem } from '../../../components/motion/index.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { DocumentPreview } from '../../../components/ui/DocumentPreview.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { cx } from '../../../components/ui/styles.js';
import { formatDay } from '../../../lib/format.js';
import { useFilePreview } from '../../../components/useFilePreview.js';
import { useApplicationsApi } from '../ApplicationsApiContext.jsx';
import { ACCEPT_ATTRIBUTE, VERIFICATION_LABELS, checkFile, correctionForDocument, effectiveDocumentLabel, formatDateTime, getPath } from '../fields.js';
import { useUploadDocument } from '../hooks.js';

const mediaName = (type) => (type === 'application/pdf' ? 'PDF' : (type || '').replace('image/', '').toUpperCase());

/**
 * One required document as a compact row: its name, when it was uploaded and one chip. Buttons: Preview (shows the
 * file right here), Open in new tab and Replace. The drop box appears only when a file is still needed or after Replace,
 * and a file chosen there can be previewed before it is uploaded.
 */
function DocumentRow({ application, requirement, label: labelProp, uploadEnabled, previews }) {
  const api = useApplicationsApi();
  const upload = useUploadDocument(application.id);
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const doc = application.documents.find((candidate) => candidate.id === requirement.documentId);
  const current = doc?.versions.find((version) => version.isCurrent) ?? doc?.versions.at(-1);
  const correction = correctionForDocument(application, requirement.documentId);
  const draft = application.status === 'DRAFT';
  const allowed = uploadEnabled && (draft || (application.status === 'NEEDS_CORRECTION' && Boolean(correction)));
  const showDrop = allowed && (!doc || replacing);
  const inputId = `upload-${requirement.type}`;
  const localKey = `new:${requirement.type}`;
  const storedKey = doc ? `${doc.id}:${current?.version}` : null;
  const label = labelProp ?? requirement.label;

  const choose = (next) => {
    previews.hide(localKey); // a preview of the old choice must not outlive it
    setFile(next);
    setProblem(next ? checkFile(next) : null);
    setDone(null);
  };
  const reset = () => {
    previews.hide(localKey);
    setFile(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const send = () => {
    const message = checkFile(file);
    setProblem(message);
    setDone(null);
    if (message) return;
    upload.mutate(
      { documentType: requirement.type, file, targetDeficiencyId: application.status === 'NEEDS_CORRECTION' ? correction?.id : undefined },
      {
        onSuccess: (result) => {
          setDone(`Uploaded version ${result.document.currentVersion}.${draft ? '' : ' It will be reviewed by an officer.'}`);
          reset();
          setReplacing(false);
        },
        onError: (error) => setProblem(error.fields?.file ?? error.fields?.targetDeficiencyId ?? error.fields?.documentType ?? error.message)
      }
    );
  };

  // A draft has not reached an officer yet, so it says "Uploaded", not "Waiting for officer review".
  const chip = !doc
    ? { tone: 'warning', icon: <CircleAlert />, text: requirement.required ? 'Still needed' : 'Optional' }
    : draft
      ? { tone: 'success', icon: <Check />, text: 'Uploaded' }
      : { tone: ({ VERIFIED_BY_OFFICER: 'success', NEEDS_CORRECTION: 'warning' })[requirement.verificationStatus] ?? 'info', icon: null, text: VERIFICATION_LABELS[requirement.verificationStatus] ?? requirement.verificationStatus };
  const stored = storedKey ? previews.previews[storedKey] : null;
  const pending = previews.previews[localKey];

  return (
    <StaggerItem as="li" id={`document-${requirement.type}`} data-document-type={requirement.type} tabIndex={-1} className="space-y-3 border-t border-line py-4 first:border-t-0 focus-visible:outline-offset-[-3px]">
      <div className="flex flex-wrap items-center gap-3.5">
        <span aria-hidden="true" className={cx('grid size-10 shrink-0 place-items-center rounded-[10px] [&_svg]:size-4', !doc || correction ? 'bg-warning-subtle text-warning' : 'bg-primary-subtle text-primary')}>
          <FileText />
        </span>
        <div className="min-w-[14rem] flex-1 space-y-0.5">
          <p className="text-base font-semibold text-ink">
            {label}
            {requirement.required ? null : <span className="font-normal text-ink-muted"> (optional)</span>}
          </p>
          <p className="text-sm text-ink-muted">
            {doc && current
              ? `Uploaded ${formatDay(current.uploadedAt)} · version ${doc.currentVersion}${current.mediaType ? ` · ${mediaName(current.mediaType)}` : ''}`
              : (requirement.help ?? 'Not uploaded yet.')}
          </p>
        </div>
        <Tag tone={chip.tone} icon={chip.icon} data-testid={`document-state-${requirement.type}`}>{chip.text}</Tag>
        {doc ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" aria-busy={previews.loading[storedKey] || undefined} onClick={() => { if (!previews.loading[storedKey]) previews.toggle(storedKey, () => api.openDocument(doc.id, doc.currentVersion), current?.mediaType); }}>
              {previews.loading[storedKey] ? 'Loading…' : stored ? 'Hide preview' : 'Preview'}<span className="sr-only"> {label}</span>
            </Button>
            <Button variant="tertiary" size="sm" onClick={() => openDocumentInNewTab(() => api.openDocument(doc.id, doc.currentVersion)).catch((error) => setProblem(error.message))}>
              Open in new tab<span className="sr-only"> {label}</span>
            </Button>
            {allowed && !replacing ? (
              <Button variant="secondary" size="sm" onClick={() => { setReplacing(true); setDone(null); }}>
                Replace<span className="sr-only"> {label}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {correction ? <Alert tone="warning" title="Correction requested" compact>{correction.reason}</Alert> : null}
      {previews.errors[storedKey] ? <p role="alert" className="text-sm font-medium text-error-ink">{previews.errors[storedKey]}</p> : null}
      {stored ? <DocumentPreview preview={stored} label={`${label}, version ${doc.currentVersion}`} /> : null}

      {showDrop ? (
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer?.files?.[0] ?? null); }}
          className={cx(
            'grid justify-items-center gap-2.5 rounded-xl border-2 border-dashed p-5 text-center transition-[background-color,border-color] duration-200 hover:border-primary hover:bg-primary-subtle',
            dragging ? 'border-primary bg-primary-subtle' : 'border-line-strong bg-page'
          )}
        >
          <Upload aria-hidden="true" className="size-4 shrink-0 text-ink" />
          <b className="text-sm font-bold text-ink">{doc ? 'Choose the replacement file' : 'Drop your file here, or choose it'}</b>
          <span className="text-sm text-ink-muted">JPG, PNG or PDF, up to 5 MB</span>
          <label htmlFor={inputId} className="sr-only">{doc ? 'Replace' : 'Upload'} {label}</label>
          <input
            id={inputId} ref={inputRef} type="file" accept={ACCEPT_ATTRIBUTE}
            className="max-w-full text-sm text-ink-muted file:mr-3 file:min-h-8 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-line-strong file:bg-secondary file:px-3 file:py-1 file:text-sm file:font-medium file:text-ink hover:file:bg-secondary-hover"
            onChange={(event) => choose(event.target.files?.[0] ?? null)}
          />
          {file ? (
            <p className="text-sm text-ink" data-testid={`chosen-${requirement.type}`}>
              <span className="font-medium">{file.name}</span>
              <span className="text-ink-muted"> · {mediaName(file.type) || 'file'} · {(file.size / 1024).toFixed(file.size > 10240 ? 0 : 1)} KB</span>
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {file && !checkFile(file) ? (
              <Button variant="secondary" size="sm" onClick={() => { if (!previews.loading[localKey]) previews.toggle(localKey, async () => file, file.type); }}>
                {previews.loading[localKey] ? 'Loading…' : pending ? 'Hide preview' : 'Preview file'}<span className="sr-only"> {label} before uploading</span>
              </Button>
            ) : null}
            <Button size="sm" onClick={send} disabled={upload.isPending || !file}>
              {upload.isPending ? 'Uploading…' : doc ? 'Upload replacement' : 'Upload'}<span className="sr-only"> {label}</span>
            </Button>
            {replacing ? <Button variant="tertiary" size="sm" onClick={() => { setReplacing(false); reset(); setProblem(null); }}>Cancel</Button> : null}
          </div>
          {pending ? <div className="w-full text-left"><DocumentPreview preview={pending} label={`${label}: the file you chose`} /></div> : null}
        </div>
      ) : null}
      {upload.isPending ? <div aria-hidden="true" className="skeleton h-1.5 max-w-xs rounded-full" /> : null}
      {problem ? <p role="alert" className="text-sm font-medium text-error-ink">{problem}</p> : null}
      {done ? (
        <motion.p role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="text-sm font-medium text-success-ink">{done}</motion.p>
      ) : null}

      {doc && doc.versions.length > 1 ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-primary underline decoration-1 underline-offset-4">Earlier versions ({doc.versions.length - 1})</summary>
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
            {doc.versions.slice().reverse().filter((version) => !version.isCurrent).map((version) => (
              <li key={version.version} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-ink-muted">
                  <span className="font-medium text-ink">Version {version.version}</span>
                  {' · '}{formatDateTime(version.uploadedAt)} · {VERIFICATION_LABELS[version.verificationStatus]}
                </span>
                <Button variant="tertiary" size="sm" onClick={() => openDocumentInNewTab(() => api.openDocument(doc.id, version.version)).catch((error) => setProblem(error.message))}>
                  View<span className="sr-only"> {label} version {version.version}</span>
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </StaggerItem>
  );
}

export function DocumentsSection({ application, edits = {}, uploadEnabled, footer }) {
  const previews = useFilePreview();
  const requirements = application.requirements.documents;
  const uploaded = requirements.filter((requirement) => application.documents.some((doc) => doc.id === requirement.documentId)).length;
  const qualificationLevel = edits?.['academics.qualificationLevel'] ?? getPath(application.declaredData, 'academics.qualificationLevel');
  const adaptedForUg = qualificationLevel === 'UG' && requirements.some((req) => req.type === 'MARKSHEET' && /postgraduate/i.test(req.label ?? ''));
  return (
    <section aria-labelledby="documents-heading" className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-4">
        <h2 id="documents-heading" className="text-xl font-semibold text-ink">Documents</h2>
        <span className="text-sm text-ink-muted">{uploaded} of {requirements.length} uploaded</span>
      </div>
      <p className="px-5 pt-3 text-sm text-ink-muted">JPG, PNG or PDF, up to 5 MB each. A clear photo of the whole page is enough.</p>
      {adaptedForUg ? (
        <Alert tone="info" className="mx-5 mt-4">
          Because you selected Undergraduate as your highest qualification, upload your undergraduate or qualifying marksheet here. Note that this scheme&apos;s eligibility rules require a postgraduate degree, which an officer will review after submission.
        </Alert>
      ) : null}
      <Stagger as="ul" step={0.05} className="px-5 py-1.5">
        {requirements.map((requirement) => (
          <DocumentRow
            key={requirement.type}
            application={application}
            requirement={requirement}
            label={effectiveDocumentLabel(requirement, application, edits)}
            uploadEnabled={uploadEnabled}
            previews={previews}
          />
        ))}
      </Stagger>
      {footer ? <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line p-4 text-sm text-ink-muted">{footer}</div> : null}
    </section>
  );
}
