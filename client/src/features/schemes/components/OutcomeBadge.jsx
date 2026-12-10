import { Check, Clock, X } from 'lucide-react';
import { Tag } from '../../../components/ui/Tag.jsx';

const STYLES = {
  PASS: { Icon: Check, text: 'Met', tone: 'success' },
  FAIL: { Icon: X, text: 'Not met', tone: 'error' },
  UNKNOWN: { Icon: Clock, text: 'Not checked', tone: 'neutral' }
};

/** Outcome shown as icon + text + colour (never colour alone). */
export function OutcomeBadge({ outcome }) {
  const { Icon, text, tone } = STYLES[outcome] ?? STYLES.UNKNOWN;
  return <Tag tone={tone} icon={<Icon />}>{text}</Tag>;
}
