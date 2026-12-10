import { useState } from 'react';
import { Reveal } from '../../../components/motion/index.js';
import { Button } from '../../../components/ui/Button.jsx';
import { Field, Textarea } from '../../../components/ui/Field.jsx';
import { SummaryList } from '../../../components/ui/SummaryList.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { linkStyles } from '../../../components/ui/styles.js';
import { DEFICIENCY_LABELS, describeTarget, documentLabel, formatDateTime } from '../fields.js';

const STATE_TONE = { OPEN: 'warning', RESPONDED: 'info', RESOLVED: 'success' };

function CorrectionItem({ item, application, onRespond, responding }) {
  const [note, setNote] = useState('');
  const active = application.status === 'NEEDS_CORRECTION' && item.status !== 'RESOLVED';
  const doc = application.documents.find((candidate) => candidate.id === item.target?.documentId);
  const noteId = `response-${item.id}`;
  const facts = [
    { key: 'reason', term: 'Reason', value: item.reason },
    item.expectedAction ? { key: 'action', term: 'What to do', value: item.expectedAction } : null,
    item.response ? {
      key: 'response',
      term: 'Your response',
      value: (
        <>
          {item.response.note ?? (item.response.documentVersion ? `Uploaded version ${item.response.documentVersion}` : 'Updated the field')}
          {item.response.respondedAt ? <span className="block text-ink-muted">{formatDateTime(item.response.respondedAt)}</span> : null}
        </>
      )
    } : null
  ].filter(Boolean);

  return (
    <li data-deficiency-id={item.id} className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold text-ink">{describeTarget(item.target, application)}</h3>
        <Tag tone={STATE_TONE[item.status] ?? 'neutral'}>{DEFICIENCY_LABELS[item.status] ?? item.status}</Tag>
      </div>
      <SummaryList dense items={facts} />
      {item.target?.field || doc ? (
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {item.target?.field ? <a className={linkStyles} href={`#field-${item.target.field}`}>Go to the field</a> : null}
          {doc ? <a className={linkStyles} href={`#document-${doc.type}`}>Go to {documentLabel(doc.type)}</a> : null}
        </p>
      ) : null}
      {active ? (
        <div className="max-w-reading space-y-3">
          <Field id={noteId} label="Add a note for the officer" hint="Optional if you changed the item itself.">
            <Textarea value={note} maxLength={1000} rows={2} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <Button variant="secondary" disabled={responding || note.trim() === ''} onClick={() => onRespond(item.id, note.trim(), () => setNote(''))}>
            Send note
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** Each correction with its exact target, reason and expected action. */
export function CorrectionsPanel({ application, onRespond, responding }) {
  if (application.deficiencies.length === 0) return null;
  return (
    <Reveal as="section" aria-labelledby="corrections-heading" className="overflow-hidden rounded-xl border border-warning-line bg-surface accent-bar">
      <div className="border-b border-warning-line bg-warning-subtle px-5 py-3 pl-6">
        <h2 id="corrections-heading" className="text-xl font-semibold text-ink">Corrections requested by the officer</h2>
      </div>
      <ul className="divide-y divide-line">
        {application.deficiencies.map((item) => (
          <CorrectionItem key={item.id} item={item} application={application} onRespond={onRespond} responding={responding} />
        ))}
      </ul>
    </Reveal>
  );
}
