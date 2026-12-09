import { useRef, useState } from 'react';
import { useApplicationsApi } from '../ApplicationsApiContext.jsx';
import { useUploadDocument } from '../hooks.js';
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

  return (
    <li id={`document-${requirement.type}`} data-document-type={requirement.type} className="space-y-2 rounded-md border border-gray-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-gray-900">
          {requirement.label} {requirement.required ? <span className="text-xs text-red-700">(required)</span> : <span className="text-xs text-gray-600">(optional)</span>}
        </p>
        <p className="text-sm text-gray-700" data-testid={`document-state-${requirement.type}`}>
          {doc ? `Version ${doc.currentVersion} · ${VERIFICATION_LABELS[requirement.verificationStatus] ?? requirement.verificationStatus}` : 'Not uploaded'}
        </p>
      </div>
      {correction ? (
        <p className="rounded bg-amber-50 px-2 py-1 text-sm text-amber-900">Correction requested: {correction.reason}</p>
      ) : null}
      {doc ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-blue-700">Versions ({doc.versions.length})</summary>
          <ul className="mt-2 space-y-1">
            {doc.versions.slice().reverse().map((version) => (
              <li key={version.version} className="flex flex-wrap items-center gap-2">
                <span>Version {version.version}{version.isCurrent ? ' (current)' : ''} · {formatDateTime(version.uploadedAt)} · {VERIFICATION_LABELS[version.verificationStatus]}</span>
                <button type="button" className="text-blue-700 underline" onClick={() => onOpen(doc.id, version.version)}>
                  View<span className="sr-only"> {requirement.label} version {version.version}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {uploadEnabled && allowed ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={inputId} className="sr-only">{doc ? 'Replace' : 'Upload'} {requirement.label}</label>
          <input id={inputId} ref={inputRef} type="file" accept={ACCEPT_ATTRIBUTE}
            className="text-sm text-gray-700 file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-gray-300 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-800 hover:file:bg-gray-200"
            onChange={(event) => { setFile(event.target.files?.[0] ?? null); setProblem(null); setDone(null); }} />
          <button type="button" onClick={send} disabled={upload.isPending || !file}
            className="rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-400">
            {upload.isPending ? 'Uploading…' : doc ? 'Upload replacement' : 'Upload'}
            <span className="sr-only"> {requirement.label}</span>
          </button>
        </div>
      ) : null}
      {problem ? <p role="alert" className="text-sm text-red-700">{problem}</p> : null}
      {done ? <p role="status" className="text-sm text-green-800">{done}</p> : null}
    </li>
  );
}

export function DocumentsSection({ application, uploadEnabled }) {
  const { open, error } = useOpenDocument();
  return (
    <section aria-labelledby="documents-heading" className="space-y-3">
      <h2 id="documents-heading" className="text-lg font-semibold text-gray-900">Documents</h2>
      <p className="text-sm text-gray-600">JPG, PNG or PDF, up to 5 MB each. A replacement becomes a new version; earlier versions are kept.</p>
      {error ? <p role="alert" className="text-sm text-red-700">The document could not be opened: {error.message}</p> : null}
      <ul className="space-y-3">
        {application.requirements.documents.map((requirement) => (
          <DocumentRow key={requirement.type} application={application} requirement={requirement} uploadEnabled={uploadEnabled} onOpen={open} />
        ))}
      </ul>
    </section>
  );
}
