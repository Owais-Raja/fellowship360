import { FIELDS, SECTION_LABELS, fieldLabel, fieldsHiddenByAnswers, getPath, requiredFieldPaths, toInputValue, visibleFields } from '../fields.js';

const inputClass = 'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100 disabled:text-gray-600 aria-[invalid=true]:border-red-500';

/**
 * Declared-data form with an explicit Save button. `edits` holds only the inputs
 * the applicant changed; everything else shows the saved value.
 */
export function DeclaredDataForm({ application, edits, errors, onChange, onSave, saving, dirty }) {
  const editable = new Set(application.editableFields);
  const required = new Set(requiredFieldPaths(application, edits));
  const fields = visibleFields(application, edits);
  const hidden = fieldsHiddenByAnswers(application, edits);
  const sections = Object.keys(SECTION_LABELS)
    .map((section) => ({ section, paths: fields.filter((path) => path.startsWith(`${section}.`)) }))
    .filter(({ paths }) => paths.length > 0);
  const canEdit = editable.size > 0;

  return (
    <form
      noValidate
      aria-labelledby="details-heading"
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <h2 id="details-heading" className="text-lg font-semibold text-gray-900">Your details</h2>
      {!canEdit ? <p className="text-sm text-gray-600">These details can no longer be changed.</p> : null}
      {sections.map(({ section, paths }) => (
        <fieldset key={section} className="space-y-4 rounded-md border border-gray-200 p-4">
          <legend className="px-1 text-sm font-semibold text-gray-800">{SECTION_LABELS[section]}</legend>
          {hidden.filter((path) => path.startsWith(`${section}.`)).map((path) => (
            <p key={path} className="rounded-md bg-gray-50 p-3 text-sm text-gray-700">
              {fieldLabel(path)} is only needed for a postgraduate qualification. Eligibility rules are checked when you submit, and an officer reviews the result.
            </p>
          ))}
          {paths.map((path) => {
            const field = FIELDS[path];
            const value = edits[path] ?? toInputValue(getPath(application.declaredData, path));
            const error = errors[path];
            const locked = !editable.has(path);
            const common = {
              id: `field-${path}`,
              name: path,
              value,
              disabled: locked,
              'aria-invalid': error ? 'true' : 'false',
              'aria-describedby': error ? `error-${path}` : undefined,
              onChange: (event) => onChange(path, event.target.value),
              className: inputClass
            };
            return (
              <div key={path}>
                <label htmlFor={`field-${path}`} className="block text-sm font-medium text-gray-800">
                  {field.label}
                  {required.has(path) ? <span className="text-red-700"> *<span className="sr-only"> required</span></span> : null}
                  {locked && application.status === 'NEEDS_CORRECTION' ? <span className="ml-2 text-xs font-normal text-gray-500">(not part of the correction)</span> : null}
                </label>
                {field.kind === 'select' ? (
                  <select {...common}>
                    <option value="">Select…</option>
                    {field.options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
                  </select>
                ) : (
                  <input {...common} type={field.kind === 'date' ? 'date' : 'number'} inputMode={field.kind === 'number' ? 'decimal' : undefined}
                    min={field.min} max={field.max} step={field.step} />
                )}
                {error ? <p id={`error-${path}`} className="mt-1 text-sm text-red-700">{error}</p> : null}
              </div>
            );
          })}
        </fieldset>
      ))}
      {canEdit ? (
        <button type="submit" disabled={saving || !dirty}
          className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-400">
          {saving ? 'Saving…' : 'Save details'}
        </button>
      ) : null}
    </form>
  );
}
