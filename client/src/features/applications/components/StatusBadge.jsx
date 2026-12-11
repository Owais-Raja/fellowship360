import { Check, CircleAlert, Clock, Eye, FileText, X } from 'lucide-react';
import { Tag } from '../../../components/ui/Tag.jsx';
import { STATUS_INFO } from '../fields.js';
import { applicantStatusLabel } from '../applicantModel.js';

// STATUS_INFO tones mapped onto the shared status vocabulary.
const TONES = { gray: 'neutral', blue: 'info', amber: 'warning', green: 'success', red: 'error' };

const ICONS = {
  DRAFT: FileText,
  SUBMITTED: Clock,
  UNDER_REVIEW: Eye,
  NEEDS_CORRECTION: CircleAlert,
  RESUBMITTED: Clock,
  APPROVED: Check,
  REJECTED: X
};

/** `audience="APPLICANT"` uses the applicant's wording ("Approved after review"); officers keep the shared words. */
export function StatusBadge({ status, className, audience }) {
  const info = STATUS_INFO[status] ?? { label: status, tone: 'gray' };
  const Icon = ICONS[status];
  return (
    <Tag data-status={status} className={className} tone={TONES[info.tone] ?? 'neutral'} icon={Icon ? <Icon /> : null}>
      {audience === 'APPLICANT' ? applicantStatusLabel(status, info.label) : info.label}
    </Tag>
  );
}
