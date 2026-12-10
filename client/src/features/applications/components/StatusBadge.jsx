import { Check, CircleAlert, Clock, Eye, FileText, X } from 'lucide-react';
import { Tag } from '../../../components/ui/Tag.jsx';
import { STATUS_INFO } from '../fields.js';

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

export function StatusBadge({ status, className }) {
  const info = STATUS_INFO[status] ?? { label: status, tone: 'gray' };
  const Icon = ICONS[status];
  return (
    <Tag data-status={status} className={className} tone={TONES[info.tone] ?? 'neutral'} icon={Icon ? <Icon /> : null}>
      {info.label}
    </Tag>
  );
}
