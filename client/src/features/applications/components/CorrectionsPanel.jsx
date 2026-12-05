import { useState } from 'react';
import { DEFICIENCY_LABELS, describeTarget, documentLabel, formatDateTime } from '../fields.js';

function CorrectionItem({ item, application, onRespond, responding }) {
  const [note, setNote] = useState('');
  const active = application.status === 'NEEDS_CORRECTION' && item.status !== 'RESOLVED';
  const doc = application.documents.find((candidate) => candidate.id === item.target?.documentId);
  const noteId = `response-${item.id}`;
  return (
    <li data-deficiency-id={item.id} className="space-y-2 rounded-md border border-amber-300 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-gray-900">{describeTarget(item.target, application)}</p>
        <span className="text-xs font-semibold text-amber-900">{DEFICIENCY_LABELS[item.status] ?? item.status}</span>
      </div>
      <p className="text-sm text-gray-800"><span className="font-medium">Reason:</span> {item.reason}</p>
      {item.expectedAction ? <p className="text-sm text-gray-800"><span className="font-medium">What to do:</span> {item.expectedAction}</p> : null}
      <p className="flex flex-wrap gap-3 text-sm">
        {item.target?.field ? <a className="text-blue-700 underline" href={`#field-${item.target.field}`}>Go to the field</a> : null}
        {doc ? <a className="text-blue-700 underline" href={`#document-${doc.type}`}>Go to {documentLabel(doc.type)}</a> : null}
      </p>
      {item.response ? (
        <p className="text-sm text-gray-700">
          Your response{item.response.respondedAt ? ` (${formatDateTime(item.response.respondedAt)})` : ''}:{' '}
          {item.response.note ?? (item.response.documentVersion ? `uploaded version ${item.response.documentVersion}` : 'updated the field')}
        </p>
      ) : null}
      {active ? (
        <div className="space-y-2">
          <label htmlFor={noteId} className="block text-sm font-medium text-gray-800">Add a note for the officer (optional if you changed the item)</label>
          <textarea id={noteId} value={note} maxLength={1000} rows={2} onChange={(event) => setNote(event.target.value)}
            className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
          <button type="button" disabled={responding || note.trim() === ''}
            onClick={() => onRespond(item.id, note.trim(), () => setNote(''))}
            className="rounded-md border border-amber-700 px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50">
            Send note
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** Each correction with its exact target, reason and expected action. */
export function CorrectionsPanel({ application, onRespond, responding }) {
  if (application.deficiencies.length === 0) return null;
  return (
    <section aria-labelledby="corrections-heading" className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-4">
      <h2 id="corrections-heading" className="text-lg font-semibold text-amber-950">Corrections requested by the officer</h2>
      <ul className="space-y-3">
        {application.deficiencies.map((item) => (
          <CorrectionItem key={item.id} item={item} application={application} onRespond={onRespond} responding={responding} />
        ))}
      </ul>
    </section>
  );
}
