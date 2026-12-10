import { Button } from '../../../components/ui/Button.jsx';
import { formatDay } from '../../../lib/format.js';
import { Field, Input, Select } from '../../../components/ui/Field.jsx';
import { FIELDS, SECTION_LABELS, fieldLabel, fieldsHiddenByAnswers, getPath, requiredFieldPaths, toInputValue, visibleFields } from '../fields.js';

/**
 * Declared-data form with an explicit Save button. `edits` holds only the inputs
 * the applicant changed; everything else shows the saved value.
 * Required fields carry aria-required; fields that are not required say "(optional)".
 */
export function DeclaredDataForm({ application, edits, errors, onChange, onSave, saving, dirty, footer }) {
  const editable = new Set(application.editableFields);
  const required = new Set(requiredFieldPaths(application, edits));
  const fields = visibleFields(application, edits);
  const hidden = fieldsHiddenByAnswers(application, edits);
  const sections = Object.keys(SECTION_LABELS)
    .map((section) => ({ section, paths: fields.filter((path) => path.startsWith(`${section}.`)) }))
    .filter(({ paths }) => paths.length > 0);
  const canEdit = editable.size > 0;
  const correcting = application.status === 'NEEDS_CORRECTION';
  const asked = new Set(
    correcting ? application.deficiencies.filter((item) => item.status !== 'RESOLVED' && item.target?.field).map((item) => item.target.field) : []
  );

  return (
    <form
      noValidate
      aria-labelledby="details-heading"
      className="rounded-xl border border-line bg-surface"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-4">
        <h2 id="details-heading" className="text-xl font-semibold text-ink">Your details</h2>
        {application.updatedAt ? <span className="text-sm text-ink-muted">Last saved {formatDay(application.updatedAt)}</span> : null}
        <p className="sr-only">
          {canEdit ? 'Your answers are kept only when you select Save details.' : 'These details can no longer be changed.'}
        </p>
      </div>
      <div className="space-y-5 p-5">
        {sections.map(({ section, paths }) => (
          <fieldset key={section} className="grid gap-5 sm:grid-cols-2">
            <legend className="sr-only">{SECTION_LABELS[section]}</legend>
            {hidden.filter((path) => path.startsWith(`${section}.`)).map((path) => (
              <p key={path} className="rounded-lg bg-surface-muted p-3 text-sm text-ink-muted sm:col-span-2">
                {fieldLabel(path)} is only needed for a postgraduate qualification. Eligibility rules are checked when you submit, and an officer reviews the result.
              </p>
            ))}
            {paths.map((path) => {
              const field = FIELDS[path];
              const value = edits[path] ?? toInputValue(getPath(application.declaredData, path));
              const locked = !editable.has(path);
              const isRequired = required.has(path);
              const common = {
                name: path,
                value,
                disabled: locked,
                'aria-required': isRequired ? 'true' : undefined,
                onChange: (event) => onChange(path, event.target.value)
              };
              return (
                <Field
                  key={path}
                  id={`field-${path}`}
                  label={field.label}
                  optional={!isRequired && !locked}
                  locked={locked}
                  flagged={asked.has(path)}
                  hint={locked && correcting ? 'Not part of the correction, so it cannot be changed.' : undefined}
                  hintHidden={locked}
                  error={errors[path]}
                >
                  {field.kind === 'select' ? (
                    <Select {...common}>
                      <option value="">Select…</option>
                      {field.options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
                    </Select>
                  ) : (
                    <Input
                      {...common}
                      type={field.kind === 'date' ? 'date' : 'number'}
                      inputMode={field.kind === 'number' ? 'decimal' : undefined}
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      suffix={field.suffix}
                    />
                  )}
                </Field>
              );
            })}
          </fieldset>
        ))}
        {canEdit || footer ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-4">
            {canEdit ? (
              <Button type="submit" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save details'}</Button>
            ) : null}
            {footer}
          </div>
        ) : null}
      </div>
    </form>
  );
}
