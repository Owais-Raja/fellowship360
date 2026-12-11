import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowRight, Check, Circle, LogOut, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Reveal } from '../../components/motion/index.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { ErrorSummary } from '../../components/ui/ErrorSummary.jsx';
import { Field, Input, Select } from '../../components/ui/Field.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { SummaryList } from '../../components/ui/SummaryList.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { buttonStyles, cx, linkStyles } from '../../components/ui/styles.js';
import { useSignOut } from '../../components/useSignOut.js';
import { useUnsavedChangesWarning } from '../applications/useUnsavedChangesWarning.js';
import { useProfile, useSaveProfile } from './hooks.js';
import { SECTIONS, errorsFor, formValues, isOptionalField, payloadFor, requiredMissing, sectionStatus } from './profileModel.js';

const sectionId = (key) => `profile-${key}`;
const STATUS_ICON = { Done: <Check />, 'To do': <Circle />, 'Optional for now': <Circle /> };

function StatusTag({ status }) {
  return <Tag tone={status.tone} icon={STATUS_ICON[status.label]}>{status.label}</Tag>;
}

function FieldInput({ section, field, value, error, onChange }) {
  const optional = isOptionalField(field, { ...value.all });
  const common = { name: field.name, value: value.own, onChange: (event) => onChange(field.name, event.target.value), invalid: Boolean(error) };
  return (
    <Field id={`${sectionId(section.key)}-${field.name}`} label={field.label} help={field.help} hint={field.hint} error={error} optional={optional} className={field.wide ? 'md:col-span-2' : undefined}>
      {field.kind === 'select' ? (
        <Select {...common} required={!optional}>
          <option value="">Select…</option>
          {field.options.map(([optionValue, label]) => <option key={optionValue} value={optionValue}>{label}</option>)}
        </Select>
      ) : (
        <Input
          {...common}
          type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'text' : field.kind ?? 'text'}
          placeholder={field.kind === 'date' ? 'DD/MM/YYYY' : undefined}
          autoComplete={field.autoComplete} inputMode={field.inputMode} maxLength={field.maxLength}
          min={field.min} max={field.max} step={field.step} suffix={field.suffix}
          spellCheck={false}
        />
      )}
    </Field>
  );
}

/** One section with its own Save, so a small change never needs the whole profile filled in. */
function ProfileSection({ section, stored, status, onDirty, onSaved, readOnlyEmail }) {
  const save = useSaveProfile();
  const [values, setValues] = useState(() => formValues(section, stored));
  const [localErrors, setLocalErrors] = useState({});
  const [savedAt, setSavedAt] = useState(null);
  const baseline = useMemo(() => formValues(section, stored), [section, stored]);
  const dirty = section.fields.some((field) => values[field.name] !== baseline[field.name]);
  const titleId = useId();

  useEffect(() => { onDirty(section.key, dirty); }, [dirty, onDirty, section.key]);

  const serverErrors = errorsFor(section, save.error?.fields);
  const errors = { ...serverErrors, ...localErrors };
  const failed = Object.keys(errors).length > 0 || (save.isError && !save.error?.fields);
  const summary = Object.entries(errors).map(([name, text]) => ({
    href: `#${sectionId(section.key)}-${name}`,
    text: `${section.fields.find((field) => field.name === name)?.label ?? name}: ${text}`
  }));

  function change(name, next) {
    setValues((current) => ({ ...current, [name]: next }));
    setSavedAt(null);
    setLocalErrors((current) => { if (!current[name]) return current; const { [name]: _gone, ...rest } = current; return rest; });
  }

  async function submit(event) {
    event.preventDefault();
    const missing = requiredMissing(section, values);
    setLocalErrors(missing);
    if (Object.keys(missing).length > 0) return;
    try {
      const profile = await save.mutateAsync(payloadFor(section, values));
      setSavedAt(Date.now());
      onSaved(profile);
    } catch { /* shown below from save.error */ }
  }

  return (
    <section id={sectionId(section.key)} aria-labelledby={titleId} className="scroll-mt-24 rounded-xl border border-line bg-surface">
      <form onSubmit={submit} noValidate>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-xl font-semibold text-ink">{section.title}</h2>
            <p className="max-w-reading text-sm text-ink-muted"><span className="font-medium text-ink">Why we ask: </span>{section.why}</p>
          </div>
          <StatusTag status={status} />
        </div>
        <fieldset disabled={save.isPending} className="space-y-4 px-5 py-4">
          <legend className="sr-only">{section.title}</legend>
          {failed ? (
            <ErrorSummary
              description={save.isError && !save.error?.fields ? save.error.message : 'Check the fields below. Nothing was saved.'}
              errors={summary}
            />
          ) : null}
          {readOnlyEmail ? (
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">Email</p>
              <p className="break-words text-ink">{readOnlyEmail}</p>
              <p className="text-sm text-ink-muted">This is how you sign in. It cannot be changed here.</p>
            </div>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2">
            {section.fields.map((field) => (
              <FieldInput key={field.name} section={section} field={field} value={{ own: values[field.name], all: values }} error={errors[field.name]} onChange={change} />
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-3">
          <Button type="submit" variant={dirty || status.label === 'To do' ? 'primary' : 'secondary'} disabled={save.isPending}>
            {save.isPending ? 'Saving…' : `Save ${section.title.toLowerCase()}`}
          </Button>
          <p role="status" className="text-sm font-medium text-success-ink">
            {savedAt && !dirty ? <><Check aria-hidden="true" className="mr-1 inline size-4" />Saved.</> : null}
          </p>
          {dirty ? <p className="text-sm text-warning-ink">You have changes that are not saved.</p> : null}
        </div>
      </form>
    </section>
  );
}

function Overview({ completeness, justFinished }) {
  const { requiredDone, requiredTotal, complete, sections } = completeness;
  return (
    <Reveal as="section" data-tour="profile-progress" aria-labelledby="profile-progress" className={cx('space-y-4 rounded-xl border bg-surface p-5', complete ? 'accent-bar-go border-line' : 'accent-bar border-warning-line')}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h2 id="profile-progress" className="text-xl font-semibold text-ink">
            {complete ? 'Your profile is ready' : `${requiredDone} of ${requiredTotal} required sections done`}
          </h2>
          <p className="max-w-reading text-sm text-ink-muted">
            {complete
              ? (justFinished ? 'Saved. ' : '') + 'You can start an application now. Officers see this information, as it was when you submitted, on your applications.'
              : 'Finish the sections marked "To do" before you apply. It takes a few minutes and you only do it once.'}
          </p>
        </div>
        {complete ? <Link to="/schemes" className={buttonStyles({ variant: 'primary' })}>Find a scheme<ArrowRight aria-hidden="true" /></Link> : null}
      </div>
      <ProgressBar value={requiredDone / requiredTotal} label="Required profile sections done" />
      <ul aria-label="Profile sections" className="flex flex-wrap gap-2">
        {SECTIONS.map((section) => {
          const status = sectionStatus(section.key, { sections });
          return (
            <li key={section.key}>
              <a href={`#${sectionId(section.key)}`} className={cx(linkStyles, 'inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm no-underline hover:bg-surface-muted')}>
                {section.title}<span className="sr-only">: {status.label}</span>
                <span aria-hidden="true" className={cx('size-2 rounded-full', status.tone === 'success' ? 'bg-success' : status.tone === 'warning' ? 'bg-warning' : 'bg-line-strong')} />
              </a>
            </li>
          );
        })}
      </ul>
    </Reveal>
  );
}

/** My profile: the applicant's details, filled in once, reused by every application and shown to officers. */
export function ProfilePage() {
  const signOut = useSignOut();
  const profile = useProfile();
  const location = useLocation();
  const [dirtyKeys, setDirtyKeys] = useState(() => new Set());
  const [justFinished, setJustFinished] = useState(false);
  useUnsavedChangesWarning(dirtyKeys.size > 0);

  const data = profile.data;
  // A link such as /account#profile-address lands on that section once it has rendered.
  useEffect(() => {
    if (!data || !location.hash) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [data, location.hash]);

  const onDirty = useMemo(() => (key, dirty) => setDirtyKeys((current) => {
    if (current.has(key) === dirty) return current;
    const next = new Set(current);
    if (dirty) next.add(key); else next.delete(key);
    return next;
  }), []);
  const wasComplete = Boolean(data?.completeness?.complete);

  return (
    <div className="max-w-page space-y-6">
      <PageHeader title="My profile" description="Fill this in once. Every application starts from it, and officers see it when you apply." />
      {profile.isPending ? <LoadingState label="Loading your profile…" /> : null}
      {profile.isError ? <ErrorState title="Your profile could not be loaded" error={profile.error} onRetry={() => profile.refetch()} /> : null}
      {data ? (
        <>
          <Overview completeness={data.completeness} justFinished={justFinished} />
          <Alert tone="info" compact>
            Sections save one at a time. We never ask for your Aadhaar number. Officers see the bank section only on approved applications.
          </Alert>
          <div className="space-y-5">
            {SECTIONS.map((section) => (
              <ProfileSection
                key={section.key}
                section={section}
                stored={section.key === 'contact' ? { name: data.contact.name, phone: data.contact.phone } : data[section.key]}
                status={sectionStatus(section.key, data.completeness)}
                readOnlyEmail={section.key === 'contact' ? data.contact.email : undefined}
                onDirty={onDirty}
                onSaved={(saved) => setJustFinished(!wasComplete && saved.completeness.complete)}
              />
            ))}
          </div>
          <section aria-labelledby="account-title" className="space-y-3 rounded-xl border border-line bg-surface p-5">
            <h2 id="account-title" className="text-xl font-semibold text-ink">Account</h2>
            <SummaryList items={[
              { key: 'role', term: 'Role', value: <Tag tone="neutral" icon={<UserRound />}>Applicant<span className="sr-only"> account</span></Tag> },
              { key: 'session', term: 'Session', value: 'You stay signed in on this device for up to 2 days, or until you sign out.' }
            ]} />
            <div>
              <button type="button" onClick={signOut} className={buttonStyles({ variant: 'secondary' })}><LogOut aria-hidden="true" />Sign out</button>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
