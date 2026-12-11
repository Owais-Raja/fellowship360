import { Lock } from 'lucide-react';
import { Alert } from '../../../components/ui/Alert.jsx';
import { InfoTip } from '../../../components/ui/InfoTip.jsx';
import { formatDateTime } from '../../../lib/format.js';
import { SECTIONS, displayRows } from '../../profile/profileModel.js';

const SHOWN = ['contact', 'personal', 'community', 'address', 'education'];

function Group({ title, rows }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <dl className="divide-y divide-line border-t border-line text-sm">
        {rows.map((row) => (
          <div key={row.label} className="grid gap-0.5 py-1.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-ink-muted">{row.label}</dt>
            <dd className="min-w-0 break-words font-medium text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * What the applicant told us on My profile, as it was when they submitted. Read-only: an officer who doubts a value
 * asks for a correction instead. Bank details appear only once the case is approved (payment), from the live profile.
 */
export function ApplicantProfileCard({ profile, bank }) {
  return (
    <section aria-labelledby="applicant-profile-title" className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="applicant-profile-title" className="text-xl font-semibold text-ink">Applicant profile</h2>
          <InfoTip label="Applicant profile">
            What the applicant entered on My profile, frozen at the moment they submitted, so you review what they actually sent. You cannot edit it. If a value looks wrong, ask for a correction.
          </InfoTip>
        </div>
        {profile?.capturedAt ? <p className="text-sm text-ink-muted">As submitted on {formatDateTime(profile.capturedAt)}</p> : null}
      </div>
      {profile ? (
        SHOWN.map((key) => {
          const section = SECTIONS.find((item) => item.key === key);
          return <Group key={key} title={section.title} rows={displayRows(section, key === 'contact' ? profile.contact : profile[key])} />;
        })
      ) : (
        <Alert tone="info" compact>No profile was saved with this case. It was submitted before applicants had a profile.</Alert>
      )}
      {bank ? (
        <Group title="Bank details (approved case)" rows={displayRows(SECTIONS.find((item) => item.key === 'bank'), bank)} />
      ) : (
        <p className="flex items-start gap-1.5 text-sm text-ink-muted">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Bank details are shown only after approval.
        </p>
      )}
    </section>
  );
}
