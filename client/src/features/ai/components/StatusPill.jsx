// Small status badges used by both panels. Built on the shared Tag, so they share
// one colour vocabulary with every other status in the app. Always icon + text,
// never colour alone, so the meaning survives for colour-blind users and screen readers.
import { Check, CircleAlert, Clock, Info, X } from 'lucide-react';
import { Tag } from '../../../components/ui/Tag.jsx';

// Panel tone names mapped onto the shared tones ('danger' is the panels' name for error).
const TONES = { success: 'success', warning: 'warning', danger: 'error', info: 'info', neutral: 'neutral' };

/** `icon` may be a short glyph string or an icon element. */
export function StatusPill({ tone = 'neutral', icon, children }) {
  return <Tag tone={TONES[tone] ?? 'neutral'} icon={icon}>{children}</Tag>;
}

const OUTCOMES = {
  PASS: { tone: 'success', Icon: Check, text: 'Met' },
  FAIL: { tone: 'danger', Icon: X, text: 'Not met' },
  // Not checked is not something the reader must fix, so it is neutral (amber is for "action needed from you").
  UNKNOWN: { tone: 'neutral', Icon: Clock, text: 'Not checked' }
};

/** Deterministic rule outcome from the backend (PASS / FAIL / UNKNOWN). */
export function OutcomePill({ outcome }) {
  const { tone, Icon, text } = OUTCOMES[outcome] ?? OUTCOMES.UNKNOWN;
  return <StatusPill tone={tone} icon={<Icon />}>{text}</StatusPill>;
}

const PRIORITIES = {
  REVIEW: { tone: 'warning', Icon: CircleAlert, text: 'Needs review' },
  INFO: { tone: 'info', Icon: Info, text: 'For information' }
};

/** AI finding priority. Deliberately no score or probability. */
export function PriorityPill({ priority }) {
  const { tone, Icon, text } = PRIORITIES[priority] ?? PRIORITIES.INFO;
  return <StatusPill tone={tone} icon={<Icon />}>{text}</StatusPill>;
}

const FLAGS = {
  VALUE_MISMATCH: { tone: 'warning', Icon: CircleAlert, text: 'Value mismatch' },
  LOW_CONFIDENCE: { tone: 'warning', Icon: CircleAlert, text: 'Low confidence' }
};

/** OCR flag computed by the server (the panel never recomputes it). */
export function FlagPill({ flag }) {
  const style = FLAGS[flag];
  if (!style) return <StatusPill tone="neutral" icon="•">{flag}</StatusPill>;
  return <StatusPill tone={style.tone} icon={<style.Icon />}>{style.text}</StatusPill>;
}
