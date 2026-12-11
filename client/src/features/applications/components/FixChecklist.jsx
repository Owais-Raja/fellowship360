import { Check, CircleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Dialog } from '../../../components/ui/Dialog.jsx';
import { Field, Textarea } from '../../../components/ui/Field.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { fieldLabel, documentLabel, formatDateTime } from '../fields.js';
import { fixSummary } from '../applicantModel.js';

function Item({ item, number, onRespond, responding, disabled }) {
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState('');
  const noteId = `note-${item.id}`;
  return (
    <li data-deficiency-id={item.id} className="space-y-3 border-t border-line py-5 first:border-t-0 first:pt-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-3 text-lg font-semibold text-ink">
          <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold text-white ${item.done ? 'bg-primary' : 'bg-warning'}`}>{number}</span>
          {item.title}
        </h3>
        {item.done
          ? <Tag tone="success" icon={<Check />}>Done</Tag>
          : <Tag tone="warning" icon={<CircleAlert />}>To do</Tag>}
      </div>
      <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[9.5rem_1fr] sm:pl-10">
        <dt className="text-ink-muted">The officer said</dt><dd className="text-ink">{item.reason}</dd>
        {item.expectedAction ? <><dt className="text-ink-muted">What to do</dt><dd className="text-ink">{item.expectedAction}</dd></> : null}
        <dt className="text-ink-muted">Your answer</dt>
        <dd className="text-ink">{item.status}{item.respondedAt ? <span className="block text-ink-muted">{formatDateTime(item.respondedAt)}</span> : null}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-2 sm:pl-10">
        {item.field ? (
          <Link to={{ search: '?step=details', hash: `#field-${item.field}` }} className={`inline-flex min-h-8 items-center rounded-lg px-3 py-1 text-sm font-medium transition-colors ${item.done ? 'border border-line-strong bg-secondary text-ink hover:bg-secondary-hover' : 'bg-primary text-white hover:bg-primary-hover'}`}>
            Change {fieldLabel(item.field).toLowerCase()}
          </Link>
        ) : null}
        {item.document ? (
          <Link to={{ search: '?step=documents', hash: `#document-${item.document.type}` }} className="inline-flex min-h-8 items-center rounded-lg border border-line-strong bg-secondary px-3 py-1 text-sm font-medium text-ink transition-colors hover:bg-secondary-hover">
            {item.done ? 'Replace again' : `Upload a new ${documentLabel(item.document.type).toLowerCase()}`}
          </Link>
        ) : null}
        {!noting ? (
          <Button variant="tertiary" size="sm" disabled={disabled} onClick={() => setNoting(true)}>
            Add a note for the officer (optional)<span className="sr-only"> about {item.title}</span>
          </Button>
        ) : null}
      </div>
      {noting ? (
        <div className="max-w-reading space-y-3 sm:pl-10">
          <Field id={noteId} label="Note for the officer" hint="Optional if you changed the item itself. A note alone also counts as your answer.">
            <Textarea value={note} maxLength={1000} rows={2} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={responding || note.trim() === ''} onClick={() => onRespond(item.id, note.trim(), () => { setNote(''); setNoting(false); })}>
              {responding ? 'Saving…' : 'Save note'}<span className="sr-only"> for {item.title}</span>
            </Button>
            <Button variant="tertiary" size="sm" onClick={() => { setNoting(false); setNote(''); }}>Cancel</Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Everything the officer asked about, with one button that sends them all back. The button switches on when every
 * item is answered (a changed answer, an uploaded file or a note), which is exactly when the server accepts it.
 */
export function FixChecklist({ application, dirty, onRespond, responding, onSend, sending, error }) {
  const [confirming, setConfirming] = useState(false);
  const { items, left, ready, title } = fixSummary(application);
  const disabled = !ready || dirty || sending;
  if (items.length === 0) return null;
  const why = dirty ? 'Save your changes first.' : left > 0 ? `${left} ${left === 1 ? 'item' : 'items'} left. Fix ${left === 1 ? 'it' : 'them'}, then send.` : 'Every item is answered.';
  return (
    <section aria-labelledby="fix-heading" className="space-y-1 overflow-hidden rounded-xl border border-warning-line bg-surface accent-bar">
      <div className="space-y-1 px-5 pb-1 pl-6 pt-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-warning-ink">What to do now</p>
        <h2 id="fix-heading" className="text-xl font-semibold text-ink">{title}</h2>
        <p className="text-sm text-ink-muted">You can change only what the officer asked about. Everything else stays as you submitted it.</p>
      </div>
      <ol className="px-5 pl-6">
        {items.map((item, index) => (
          <Item key={item.id} item={item} number={index + 1} onRespond={onRespond} responding={responding} disabled={sending} />
        ))}
      </ol>
      {error ? <div className="px-5 pb-2 pl-6"><Alert tone="error" role="alert">{error.status === 409 ? 'This application changed since you opened it. Reload the page and try again.' : error.message}{error.requestId ? ` (Reference: ${error.requestId})` : ''}</Alert></div> : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-4 pl-6">
        <Button size="lg" disabled={disabled} onClick={() => setConfirming(true)}>{sending ? 'Sending…' : 'Send corrections to the officer'}</Button>
        <p className="text-sm text-ink-muted" aria-live="polite">{why}</p>
        <p className="w-full text-sm text-ink-muted sm:w-auto sm:ml-auto">Sending moves your application back to review. You cannot change it again until the officer replies.</p>
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Send your corrections?"
        description="Your corrections go to the officer. You cannot change them afterwards unless the officer asks again."
        actions={(
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>Not yet</Button>
            <Button disabled={disabled} onClick={() => { setConfirming(false); onSend(); }}>Yes, send them</Button>
          </>
        )}
      />
    </section>
  );
}
