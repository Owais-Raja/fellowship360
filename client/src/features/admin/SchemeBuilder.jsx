import { useId, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Field, Input, Select, Textarea } from '../../components/ui/Field.jsx';
import { DOCUMENT_LABELS } from '../../lib/labels.js';

const FIELD_OPTIONS = [
  ['profile.category', 'Category (e.g. ST, PVTG)'],
  ['profile.familyIncome', 'Annual family income (INR)'],
  ['profile.dateOfBirth', 'Date of birth'],
  ['derived.ageYears', 'Age in years (derived at cycle date)'],
  ['academics.qualificationLevel', 'Highest qualification (UG / PG)'],
  ['academics.qualifyingPercent', 'Qualifying exam percentage'],
  ['academics.pgPercent', 'Postgraduate percentage'],
  ['admission.programLevel', 'Programme level (UG / MASTERS / MPHIL / PHD)'],
  ['admission.mode', 'Study mode (FULL_TIME / PART_TIME)'],
  ['admission.institutionQsRank', 'Institution QS rank']
];

const NUMERIC_FIELDS = new Set([
  'profile.familyIncome',
  'derived.ageYears',
  'academics.qualifyingPercent',
  'academics.pgPercent',
  'admission.institutionQsRank'
]);

const MERIT_FIELDS = [
  ['academics.pgPercent', 'Postgraduate percentage'],
  ['academics.qualifyingPercent', 'Qualifying exam percentage'],
  ['admission.institutionQsRank', 'Institution QS rank'],
  ['profile.familyIncome', 'Annual family income']
];

const DEFAULT_DOCS = [
  { type: 'PHOTO', label: DOCUMENT_LABELS.PHOTO, enabled: true, required: true },
  { type: 'DOB_PROOF', label: DOCUMENT_LABELS.DOB_PROOF, enabled: true, required: true },
  { type: 'CATEGORY_CERTIFICATE', label: DOCUMENT_LABELS.CATEGORY_CERTIFICATE, enabled: true, required: true },
  { type: 'MARKSHEET', label: DOCUMENT_LABELS.MARKSHEET, enabled: true, required: true },
  { type: 'INCOME_CERTIFICATE', label: DOCUMENT_LABELS.INCOME_CERTIFICATE, enabled: false, required: true },
  { type: 'ADMISSION_LETTER', label: DOCUMENT_LABELS.ADMISSION_LETTER, enabled: false, required: true }
];

const createRuleRow = (index = 1) => ({
  key: `rule-${Date.now()}-${index}`,
  field: 'profile.category',
  op: 'equals',
  value: 'ST',
  sourceText: 'Applicant must belong to a Scheduled Tribe.'
});

function parseRuleValue(field, op, raw) {
  if (op === 'exists') return undefined;
  const trimmed = String(raw ?? '').trim();
  if (op === 'in') {
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (NUMERIC_FIELDS.has(field) && Number.isFinite(Number(item)) ? Number(item) : item));
  }
  if (op === 'gte' || op === 'lte' || NUMERIC_FIELDS.has(field)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && trimmed !== '' ? num : trimmed;
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  return trimmed;
}

function sanitizeSegment(value, fallback) {
  const cleaned = String(value ?? '').toUpperCase().replace(/[^A-Z0-9_]/g, '_').replace(/^[^A-Z]+/, '');
  return cleaned || fallback;
}

export function SchemeBuilder({ onPublish, onCancel, defaultDemoLabel = 'Demo configuration — official notification prevails.' }) {
  const formId = useId();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [version, setVersion] = useState('v1');
  const [description, setDescription] = useState('');
  const [demoLabel, setDemoLabel] = useState(defaultDemoLabel);
  const [groupMode, setGroupMode] = useState('all');
  const [rules, setRules] = useState([createRuleRow(1)]);
  const [docs, setDocs] = useState(DEFAULT_DOCS);
  const [meritDescription, setMeritDescription] = useState('Officer-confirmed qualifying percentage, highest first.');
  const [meritField, setMeritField] = useState('academics.qualifyingPercent');
  const [meritDir, setMeritDir] = useState('DESC');

  const [createInitialCycle, setCreateInitialCycle] = useState(true);
  const [cycleId, setCycleId] = useState('');
  const [cycleYear, setCycleYear] = useState(2026);
  const [cycleStatus, setCycleStatus] = useState('OPEN');
  const [opensOn, setOpensOn] = useState('2026-12-01');
  const [closesOn, setClosesOn] = useState('2027-03-31');
  const [ageAsOfDate, setAgeAsOfDate] = useState('2026-07-01');
  const [seats, setSeats] = useState('10');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const normalizedCode = code.trim().toUpperCase();
  const effectiveCycleId = cycleId.trim() || (normalizedCode ? `${normalizedCode}-${cycleYear}-${String(Number(cycleYear) + 1).slice(-2)}` : '');

  function updateRule(key, patch) {
    setRules((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function updateDoc(type, patch) {
    setDocs((current) => current.map((item) => (item.type === type ? { ...item, ...patch } : item)));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    const enabledDocs = docs.filter((item) => item.enabled).map(({ type, label, required }) => ({
      type,
      label: label.trim() || DOCUMENT_LABELS[type] || type,
      required
    }));

    if (enabledDocs.length === 0) {
      setError({ message: 'Select at least one required or optional document.' });
      return;
    }

    const prefix = sanitizeSegment(normalizedCode, 'SCHEME');
    const usedIds = new Set();
    const ruleChildren = rules.map((row, index) => {
      const suffix = sanitizeSegment(row.field.split('.').pop(), `RULE_${index + 1}`);
      let id = `${prefix}.${suffix}`;
      if (usedIds.has(id)) id = `${id}_${index + 1}`;
      usedIds.add(id);

      const node = {
        id,
        field: row.field,
        op: row.op,
        source: { text: row.sourceText.trim() || `${row.field} ${row.op}` }
      };
      if (row.op !== 'exists') {
        node.value = parseRuleValue(row.field, row.op, row.value);
      }
      return node;
    });

    const schemePayload = {
      code: normalizedCode,
      name: name.trim(),
      version: version.trim(),
      demoLabel: demoLabel.trim() || defaultDemoLabel,
      ...(description.trim() ? { description: description.trim() } : {}),
      rules: {
        id: `${prefix}.ROOT`,
        [groupMode]: ruleChildren
      },
      documentRequirements: enabledDocs,
      meritStrategy: {
        id: `${prefix}_MERIT_${meritDir}`,
        description: meritDescription.trim() || `Sorted by ${meritField} (${meritDir}).`,
        inputSource: 'OFFICER_CONFIRMED',
        tieMethod: 'COMPETITION',
        sortKeys: [{ field: meritField, direction: meritDir }]
      }
    };

    const cyclePayload = createInitialCycle ? {
      id: effectiveCycleId,
      schemeCode: normalizedCode,
      schemeVersion: version.trim(),
      year: Number(cycleYear),
      status: cycleStatus,
      opensOn,
      closesOn,
      ageAsOfDate,
      ...(Number(seats) > 0 ? { quota: { demoOnly: true, seats: Number(seats) } } : {})
    } : null;

    setSubmitting(true);
    try {
      await onPublish({ scheme: schemePayload, cycle: cyclePayload });
    } catch (caught) {
      setError(caught);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h3 className="text-lg font-semibold text-ink">Publish new scholarship scheme</h3>
          <p className="text-sm text-ink-muted">
            Published scheme versions are immutable so past applications and merit rankings stay reproducible.
          </p>
        </div>
        {onCancel ? <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Close</Button> : null}
      </div>

      {error ? (
        <Alert tone="error" role="alert">
          <p className="font-medium">{error.message}</p>
          {error.fields ? (
            <ul className="mt-1 list-disc pl-5 text-sm">
              {Object.entries(error.fields).map(([field, msg]) => (
                <li key={field}><span className="font-mono">{field}</span>: {msg}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={`${formId}-code`} label="Scheme code" hint="Upper-case letters/digits, e.g. POST_MATRIC">
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="POST_MATRIC" required />
        </Field>
        <Field id={`${formId}-name`} label="Scholarship name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Post-Matric Scholarship for ST Students" required />
        </Field>
        <Field id={`${formId}-version`} label="Configuration version" hint="Lower-case, e.g. v1 or demo-v2">
          <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="v1" required />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${formId}-desc`} label="Description" optional>
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short summary of who this scholarship supports." />
        </Field>
        <Field id={`${formId}-demo-label`} label="Policy notice label">
          <Input value={demoLabel} onChange={(e) => setDemoLabel(e.target.value)} required />
        </Field>
      </div>

      <fieldset className="space-y-3 rounded-lg border border-line bg-page p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <legend className="text-base font-semibold text-ink">Eligibility rules</legend>
          <div className="flex items-center gap-2">
            <label htmlFor={`${formId}-group-mode`} className="text-sm text-ink-muted">Match:</label>
            <Select id={`${formId}-group-mode`} value={groupMode} onChange={(e) => setGroupMode(e.target.value)} className="w-auto">
              <option value="all">All rules (AND)</option>
              <option value="any">Any rule (OR)</option>
            </Select>
          </div>
        </div>

        <div className="space-y-3">
          {rules.map((row, index) => (
            <div key={row.key} className="grid gap-3 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[1.3fr_0.8fr_1fr_auto]">
              <Field label={`Rule ${index + 1} field`}>
                <Select value={row.field} onChange={(e) => updateRule(row.key, { field: e.target.value })}>
                  {FIELD_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </Field>
              <Field label="Operator">
                <Select value={row.op} onChange={(e) => updateRule(row.key, { op: e.target.value })}>
                  <option value="equals">equals</option>
                  <option value="gte">&gt;= (at least)</option>
                  <option value="lte">&lt;= (at most)</option>
                  <option value="in">in list (comma-separated)</option>
                  <option value="exists">is provided (exists)</option>
                </Select>
              </Field>
              <Field label="Expected value" hint={row.op === 'in' ? 'Comma-separated, e.g. ST, PVTG' : undefined}>
                <Input
                  value={row.op === 'exists' ? '' : row.value}
                  disabled={row.op === 'exists'}
                  placeholder={row.op === 'exists' ? 'No value needed' : 'Value'}
                  onChange={(e) => updateRule(row.key, { value: e.target.value })}
                />
              </Field>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  disabled={rules.length <= 1}
                  onClick={() => setRules((current) => current.filter((item) => item.key !== row.key))}
                  aria-label={`Remove rule ${index + 1}`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <div className="sm:col-span-4">
                <Field label="Rule explanation (shown to applicants and officers)">
                  <Input value={row.sourceText} onChange={(e) => updateRule(row.key, { sourceText: e.target.value })} required />
                </Field>
              </div>
            </div>
          ))}
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={() => setRules((current) => [...current, createRuleRow(current.length + 1)])}>
          <Plus className="size-4" aria-hidden="true" />Add eligibility rule
        </Button>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-line bg-page p-4">
        <legend className="text-base font-semibold text-ink">Document checklist</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {docs.map((doc) => (
            <div key={doc.type} className="space-y-2 rounded-lg border border-line bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={doc.enabled}
                    onChange={(e) => updateDoc(doc.type, { enabled: e.target.checked })}
                  />
                  <span>{doc.type}</span>
                </label>
                {doc.enabled ? (
                  <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={doc.required}
                      onChange={(e) => updateDoc(doc.type, { required: e.target.checked })}
                    />
                    Required
                  </label>
                ) : null}
              </div>
              {doc.enabled ? (
                <Input
                  aria-label={`${doc.type} label`}
                  value={doc.label}
                  onChange={(e) => updateDoc(doc.type, { label: e.target.value })}
                  required
                />
              ) : null}
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-line bg-page p-4">
        <legend className="text-base font-semibold text-ink">Merit ranking strategy</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Primary ranking field">
            <Select value={meritField} onChange={(e) => setMeritField(e.target.value)}>
              {MERIT_FIELDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Sort order">
            <Select value={meritDir} onChange={(e) => setMeritDir(e.target.value)}>
              <option value="DESC">Highest first (DESC)</option>
              <option value="ASC">Lowest first (ASC)</option>
            </Select>
          </Field>
          <Field label="Ranking description">
            <Input value={meritDescription} onChange={(e) => setMeritDescription(e.target.value)} required />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-line bg-page p-4">
        <label className="inline-flex items-center gap-2 text-base font-semibold text-ink">
          <input
            type="checkbox"
            checked={createInitialCycle}
            onChange={(e) => setCreateInitialCycle(e.target.checked)}
          />
          <span>Create initial application cycle immediately</span>
        </label>
        {createInitialCycle ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Cycle ID" hint="Leave blank to auto-generate">
              <Input value={cycleId} onChange={(e) => setCycleId(e.target.value)} placeholder={effectiveCycleId || 'CODE-2026-27'} />
            </Field>
            <Field label="Academic year">
              <Input type="number" value={cycleYear} onChange={(e) => setCycleYear(e.target.value)} required />
            </Field>
            <Field label="Initial status">
              <Select value={cycleStatus} onChange={(e) => setCycleStatus(e.target.value)}>
                <option value="OPEN">OPEN (applicants can apply now)</option>
                <option value="UPCOMING">UPCOMING (scheduled only)</option>
              </Select>
            </Field>
            <Field label="Opens on">
              <Input type="date" value={opensOn} onChange={(e) => setOpensOn(e.target.value)} required />
            </Field>
            <Field label="Closes on">
              <Input type="date" value={closesOn} onChange={(e) => setClosesOn(e.target.value)} required />
            </Field>
            <Field label="Age calculated as of">
              <Input type="date" value={ageAsOfDate} onChange={(e) => setAgeAsOfDate(e.target.value)} required />
            </Field>
            <Field label="Illustrative seats" optional>
              <Input type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} />
            </Field>
          </div>
        ) : null}
      </fieldset>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        {onCancel ? <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Publishing…' : 'Publish scholarship scheme'}
        </Button>
      </div>
    </form>
  );
}
