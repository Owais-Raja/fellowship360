import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, Upload } from 'lucide-react';
import { RingOnce, Stagger, StaggerItem } from '../../../components/motion/index.js';
import { cx } from '../../../components/ui/styles.js';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { useApplicationsApi } from '../ApplicationsApiContext.jsx';
import { useUploadDocument } from '../hooks.js';
import { formatDay } from '../../../lib/format.js';
import { ACCEPT_ATTRIBUTE, VERIFICATION_LABELS, checkFile, correctionForDocument, formatDateTime } from '../fields.js';

/** Opens one exact document version in a new tab through the authorized endpoint. */
function useOpenDocument() {
  const api = useApplicationsApi();
  const [error, setError] = useState(null);
  const open = async (documentId, version) => {
    setError(null);
    // Open the tab synchronously (inside the click) so pop-up blockers allow it, then load the file.
    const tab = window.open('', '_blank');
    try {
      const blob = await api.openDocument(documentId, version);
      const url = URL.createObjectURL(blob);
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      tab?.close();
      setError(caught);
    }
  };
  return { open, error };
}

function DocumentRow({ application, requirement, uploadEnabled, onOpen }) {
  const upload = useUploadDocument(application.id);
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(null);
  const [dragging, setDragging] = useState(false);
  const doc = application.documents.find((candidate) => candidate.id === requirement.documentId);
  const correction = correctionForDocument(application, requirement.documentId);
  const allowed = application.status === 'DRAFT' || (application.status === 'NEEDS_CORRECTION' && Boolean(correction));
  const inputId = `upload-${requirement.type}`;

  const send = () => {
    const message = checkFile(file);
    setProblem(message);
    setDone(null);
    if (message) return;
    upload.mutate(
      { documentType: requirement.type, file, targetDeficiencyId: application.status === 'NEEDS_CORRECTION' ? correction?.id : undefined },
      {
        onSuccess: (result) => {
          setDone(`Uploaded version ${result.document.currentVersion}. It will be reviewed by an officer.`);
          setFile(null);
          if (inputRef.current) inputRef.current.value = '';
        },
        onError: (error) => setProblem(error.fields?.file ?? error.fields?.targetDeficiencyId ?? error.fields?.documentType ?? error.message)
      }
    );
  };

  const stateTone = !doc ? 'neutral' : ({ VERIFIED_BY_OFFICER: 'success', NEEDS_CORRECTION: 'warning' })[requirement.verificationStatus] ?? 'info';

  const current = doc?.versions.find((version) => version.isCurrent) ?? doc?.versions.at(-1);

  return (
    <StaggerItem as="li" id={`document-${requirement.type}`} data-document-type={requirement.type} tabIndex={-1} className="flex items-center gap-3.5 border-t border-line py-3.5 first:border-t-0 focus-visible:outline-offset-[-3px]">
      <span aria-hidden="true" className={cx('relative grid size-10 shrink-0 place-items-center rounded-[10px] [&_svg]:size-4', correction ? 'bg-warning-subtle text-warning' : 'bg-primary-subtle text-primary')}>
        <FileText />
        {correction ? <RingOnce /> : null}
      </span>
      <div className="flex min-w-0 grow flex-col gap-1">
        <p className="text-sm font-bold text-ink">
          {requirement.label}
          {requirement.required ? null : <span className="font-normal text-ink-muted"> (optional)</span>}
        </p>
        {current && formatDay(current.uploadedAt) ? <span className="text-sm text-ink-muted">Uploaded {formatDay(current.uploadedAt)}</span> : null}
        {correction ? (
          <Alert tone="warning" title="Correction requested" compact className="mt-2">{correction.reason}</Alert>
        ) : null}
        {doc ? (
          <details className="group mt-1 text-sm">
            <summary className="cursor-pointer font-medium text-primary underline decoration-1 underline-offset-4">Versions ({doc.versions.length})</summary>
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
              {doc.versions.slice().reverse().map((version) => (
                <li key={version.version} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="text-ink-muted">
                    <span className="font-medium text-ink">Version {version.version}{version.isCurrent ? ' (current)' : ''}</span>
                    {' · '}{formatDateTime(version.uploadedAt)} · {VERIFICATION_LABELS[version.verificationStatus]}
                  </span>
                  <Button variant="tertiary" onClick={() => onOpen(doc.id, version.version)}>
                    View<span className="sr-only"> {requirement.label} version {version.version}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {uploadEnabled && allowed ? (
          <div
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              // Same path as choosing a file: the file is checked when Upload is pressed.
              setFile(event.dataTransfer?.files?.[0] ?? null);
              setProblem(null);
              setDone(null);
            }}
            className={cx(
              'mt-2 grid justify-items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition-[background-color,border-color] duration-200 hover:border-primary hover:bg-primary-subtle',
              dragging ? 'border-primary bg-primary-subtle' : 'border-line-strong bg-page'
            )}
          >
            <Upload aria-hidden="true" className="size-4 shrink-0 text-ink" />
            <b className="text-sm font-bold text-ink">{doc ? 'Drop a replacement here' : 'Drop a file here'}</b>
            <span className="text-sm text-ink-muted">JPG, PNG or PDF, up to 5 MB</span>
            <label htmlFor={inputId} className="sr-only">{doc ? 'Replace' : 'Upload'} {requirement.label}</label>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <input id={inputId} ref={inputRef} type="file" accept={ACCEPT_ATTRIBUTE}
                className="max-w-full text-sm text-ink-muted file:mr-3 file:min-h-8 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-line-strong file:bg-secondary file:px-3 file:py-1 file:text-sm file:font-medium file:text-ink hover:file:bg-secondary-hover"
                onChange={(event) => { setFile(event.target.files?.[0] ?? null); setProblem(null); setDone(null); }} />
              <Button size="sm" onClick={send} disabled={upload.isPending || !file}>
                {upload.isPending ? 'Uploading…' : doc ? 'Upload replacement' : 'Upload'}
                <span className="sr-only"> {requirement.label}</span>
              </Button>
            </div>
          </div>
        ) : null}
        {upload.isPending ? <div aria-hidden="true" className="skeleton h-1.5 max-w-xs rounded-full" /> : null}
        {problem ? <p role="alert" className="text-sm font-medium text-error-ink">{problem}</p> : null}
        {done ? (
          <motion.p role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="text-sm font-medium text-success-ink">{done}</motion.p>
        ) : null}
      </div>
      <Tag tone={stateTone} data-testid={`document-state-${requirement.type}`} className="self-center">
        {doc ? `Version ${doc.currentVersion} · ${VERIFICATION_LABELS[requirement.verificationStatus] ?? requirement.verificationStatus}` : 'Not uploaded'}
      </Tag>
    </StaggerItem>
  );
}

export function DocumentsSection({ application, uploadEnabled, footer }) {
  const { open, error } = useOpenDocument();
  const requirements = application.requirements.documents;
  const uploaded = requirements.filter((requirement) => application.documents.some((doc) => doc.id === requirement.documentId)).length;
  return (
    <section aria-labelledby="documents-heading" className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-4">
        <h2 id="documents-heading" className="text-xl font-semibold text-ink">Documents</h2>
        <span className="text-sm text-ink-muted">{uploaded} of {requirements.length} uploaded</span>
        <p className="sr-only">JPG, PNG or PDF, up to 5 MB each. A replacement becomes a new version; earlier versions are kept.</p>
      </div>
      {error ? <Alert tone="error" className="mx-5 mt-4">The document could not be opened: {error.message}</Alert> : null}
      <Stagger as="ul" step={0.05} className="px-5 py-1.5">
        {requirements.map((requirement) => (
          <DocumentRow key={requirement.type} application={application} requirement={requirement} uploadEnabled={uploadEnabled} onOpen={open} />
        ))}
      </Stagger>
      {footer ? <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line p-4 text-sm text-ink-muted">{footer}</div> : null}
    </section>
  );
}
