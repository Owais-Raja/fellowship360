import { Input, Select } from '../../../components/ui/Field.jsx';
import { FIELDS } from '../../applications/fields.js';

/**
 * The value box fits the detail being confirmed: a pick-list for details with fixed answers (so "PG" is
 * never mistyped), a number box for numbers, a date box for dates. Nothing is typed until a detail is chosen.
 */
export function ValueInput({ field, value, onChange }) {
  const meta = FIELDS[field];
  if (!field) return <Input value="" disabled placeholder="Choose a detail first" readOnly />;
  if (meta?.kind === 'select') {
    return (
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Select the value on the document</option>
        {meta.options.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </Select>
    );
  }
  if (meta?.kind === 'number') {
    return <Input type="number" inputMode="decimal" min={meta.min} max={meta.max} step={meta.step ?? 'any'} suffix={meta.suffix} value={value} onChange={(event) => onChange(event.target.value)} />;
  }
  if (meta?.kind === 'date') return <Input type="date" value={value} onChange={(event) => onChange(event.target.value)} />;
  return <Input value={value} onChange={(event) => onChange(event.target.value)} />;
}
