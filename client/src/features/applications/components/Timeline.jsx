import { motion } from 'framer-motion';
import { EASE } from '../../../lib/motion.js';
import { STATUS_INFO, formatDateTime } from '../fields.js';
import { applicantStatusLabel } from '../applicantModel.js';

const ACTOR = { APPLICANT: 'You', OFFICER: 'Officer', ADMIN: 'Admin' };

/** The vertical rule beside the entries: it draws downwards once when it scrolls into view. */
function Line() {
  return (
    <motion.span
      aria-hidden="true"
      className="absolute inset-y-0 -left-0.5 w-0.5 origin-top rounded-full bg-line"
      initial={{ scaleY: 0 }}
      whileInView={{ scaleY: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, ease: EASE }}
    />
  );
}

function Entry({ entry, audience }) {
  return (
    <li className="relative text-sm">
      <motion.span
        aria-hidden="true"
        className={`absolute top-1.5 -left-[29px] size-3 rounded-full border-2 border-page ${entry.to === 'NEEDS_CORRECTION' ? 'bg-warning' : 'bg-primary'}`}
        initial={{ scale: 0 }}
        whileInView={{ scale: 1 }}
        viewport={{ once: true }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      />
      <p className="font-bold text-ink">{audience === 'APPLICANT' ? applicantStatusLabel(entry.to, STATUS_INFO[entry.to]?.label) : (STATUS_INFO[entry.to]?.label ?? entry.to)}</p>
      <p className="text-ink-muted">
        <time dateTime={entry.at}>{formatDateTime(entry.at)}</time> · {ACTOR[entry.actorRole] ?? entry.actorRole}
      </p>
    </li>
  );
}

/** Timestamped status history, newest last. The latest change shows; earlier ones are collapsed. */
export function Timeline({ entries, audience }) {
  const latest = entries.at(-1);
  const earlier = entries.slice(0, -1);
  return (
    <section aria-labelledby="timeline-heading" className="space-y-3">
      <h2 id="timeline-heading" className="text-xl font-semibold text-ink">History</h2>
      {earlier.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-primary underline decoration-1 underline-offset-4">
            Show earlier changes ({earlier.length})
          </summary>
          <ol className="relative mt-3 ml-1.5 space-y-5 pl-[22px]">
            <Line />
            {earlier.map((entry) => <Entry key={`${entry.revision}-${entry.to}`} entry={entry} audience={audience} />)}
          </ol>
        </details>
      ) : null}
      {latest ? (
        <ol className="relative ml-1.5 pl-[22px]" aria-label="Latest change">
          <Line />
          <Entry entry={latest} audience={audience} />
        </ol>
      ) : null}
    </section>
  );
}
