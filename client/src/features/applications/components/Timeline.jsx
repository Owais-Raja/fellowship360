import { STATUS_INFO, formatDateTime } from '../fields.js';

const ACTOR = { APPLICANT: 'You', OFFICER: 'Officer', ADMIN: 'Admin' };

/** Timestamped status history, newest last. */
export function Timeline({ entries }) {
  return (
    <section aria-labelledby="timeline-heading" className="space-y-2">
      <h2 id="timeline-heading" className="text-lg font-semibold text-gray-900">Status timeline</h2>
      <ol className="space-y-2 border-l-2 border-gray-200 pl-4">
        {entries.map((entry) => (
          <li key={`${entry.revision}-${entry.to}`} className="text-sm">
            <p className="font-medium text-gray-900">{STATUS_INFO[entry.to]?.label ?? entry.to}</p>
            <p className="text-gray-600">
              <time dateTime={entry.at}>{formatDateTime(entry.at)}</time> · {ACTOR[entry.actorRole] ?? entry.actorRole}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
