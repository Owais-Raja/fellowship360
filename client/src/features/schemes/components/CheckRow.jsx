import { OutcomeBadge } from './OutcomeBadge.jsx';
import { explainCheck, fieldLabel } from '../explanations.js';

// Age is derived from the date of birth, so that is the field to fix.
const editableField = (field) => (field === 'derived.ageYears' ? 'profile.dateOfBirth' : field);

export function CheckRow({ check, context, getFieldHref, notNeeded = false }) {
  const { title, detail } = explainCheck(check, context);
  const target = editableField(check.field);
  const href = !notNeeded && check.outcome !== 'PASS' && getFieldHref ? getFieldHref(target) : undefined;
  return (
    <div className={`flex items-start gap-3 ${notNeeded ? 'opacity-60' : ''}`} data-check-id={check.checkId}>
      <OutcomeBadge outcome={check.outcome} />
      <div className="min-w-0">
        <p className="text-sm text-gray-900">{check.source}</p>
        <p className="text-sm text-gray-700">
          <strong>{title}.</strong> {detail}
          {notNeeded ? ' Not needed: another option is met.' : ''}
        </p>
        {href ? (
          <a href={href} className="text-sm font-medium text-blue-700 underline">
            Go to {fieldLabel(target)}
          </a>
        ) : null}
      </div>
    </div>
  );
}
