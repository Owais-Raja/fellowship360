import { motion } from 'framer-motion';
import { OutcomeBadge } from './OutcomeBadge.jsx';
import { explainCheck, fieldLabel } from '../explanations.js';

// Age is derived from the date of birth, so that is the field to fix.
const editableField = (field) => (field === 'derived.ageYears' ? 'profile.dateOfBirth' : field);

export function CheckRow({ check, context, getFieldHref, notNeeded = false }) {
  const { title, detail } = explainCheck(check, context);
  const target = editableField(check.field);
  const href = !notNeeded && check.outcome !== 'PASS' && getFieldHref ? getFieldHref(target) : undefined;
  return (
    <motion.div
      className={`flex items-start gap-3 ${notNeeded ? 'opacity-60' : ''}`}
      data-check-id={check.checkId}
      initial={{ opacity: 0, y: 6 }}
      whileInView={{ opacity: notNeeded ? 0.6 : 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
    >
      <OutcomeBadge outcome={check.outcome} />
      <div className="min-w-0">
        <p className="text-sm text-ink">{check.source}</p>
        <p className="text-sm text-ink-muted">
          <strong>{title}.</strong> {detail}
          {notNeeded ? ' Not needed: another option is met.' : ''}
        </p>
        {href ? (
          <a href={href} className="text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover">
            Go to {fieldLabel(target)}
          </a>
        ) : null}
      </div>
    </motion.div>
  );
}
