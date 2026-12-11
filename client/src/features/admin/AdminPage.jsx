import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.js';
import { roleLabel } from '../../auth/roles.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Field, Input, Select } from '../../components/ui/Field.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews.jsx';
import { Table, Td, Th } from '../../components/ui/Table.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { buttonStyles, cx, linkStyles } from '../../components/ui/styles.js';
import { formatDateTime } from '../../lib/format.js';
import { StatusBadge } from '../applications/components/StatusBadge.jsx';
import { STATUS_INFO } from '../applications/fields.js';
import { SchemeBuilder } from './SchemeBuilder.jsx';

const TABS = [
  ['applications', 'Applications'],
  ['schemes', 'Schemes & cycles'],
  ['users', 'Users & roles'],
  ['audit', 'Audit log']
];

const APP_STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'NEEDS_CORRECTION', 'RESUBMITTED', 'APPROVED', 'REJECTED'];
const CYCLE_TONES = { OPEN: 'success', UPCOMING: 'info', CLOSED: 'neutral' };

export function AdminPage({ api }) {
  const { user: currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = TABS.some(([id]) => id === rawTab) ? rawTab : 'applications';

  const [applications, setApplications] = useState([]);
  const [schemesData, setSchemesData] = useState(null);
  const [users, setUsers] = useState([]);
  const [auditEvents, setAuditEvents] = useState([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [appFilterScheme, setAppFilterScheme] = useState('');
  const [appFilterStatus, setAppFilterStatus] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [showBuilder, setShowBuilder] = useState(false);
  const [cycleFormFor, setCycleFormFor] = useState(null);
  const [cycleDraft, setCycleDraft] = useState({
    id: '',
    year: 2027,
    status: 'OPEN',
    opensOn: '2027-01-01',
    closesOn: '2027-03-31',
    ageAsOfDate: '2027-01-01',
    seats: '10'
  });

  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'OFFICER' });

  const [auditEntityType, setAuditEntityType] = useState('');
  const [auditActorRole, setAuditActorRole] = useState('');
  const schemesLoadedRef = useRef(false);

  const setTab = (tab) => {
    setNotice('');
    setError('');
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', tab);
      return next;
    }, { replace: true });
  };

  const loadActiveTab = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (activeTab === 'applications') {
        const [apps, schemes] = await Promise.all([
          api.listApplications({ schemeCode: appFilterScheme, status: appFilterStatus }),
          schemesLoadedRef.current ? Promise.resolve(null) : api.listSchemes().catch(() => null)
        ]);
        setApplications(apps);
        if (schemes) {
          schemesLoadedRef.current = true;
          setSchemesData(schemes);
        }
      } else if (activeTab === 'schemes') {
        const schemes = await api.listSchemes();
        schemesLoadedRef.current = true;
        setSchemesData(schemes);
      } else if (activeTab === 'users') {
        setUsers(await api.listUsers());
      } else if (activeTab === 'audit') {
        setAuditEvents(await api.listAudit({ entityType: auditEntityType, actorRole: auditActorRole, limit: 100 }));
      }
    } catch (caught) {
      setError(caught.message || 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, api, appFilterScheme, appFilterStatus, auditActorRole, auditEntityType]);

  useEffect(() => {
    loadActiveTab();
  }, [loadActiveTab]);

  const availableSchemeCodes = useMemo(() => {
    const codes = new Set(['NFST', 'NOS']);
    for (const s of schemesData?.schemes || []) codes.add(s.code);
    for (const app of applications) codes.add(app.schemeCode);
    return [...codes];
  }, [schemesData, applications]);

  async function handleDeleteApplication() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.deleteApplication(target.id);
      setNotice(`Deleted application ${target.id}.`);
      setApplications((current) => current.filter((item) => item.id !== target.id));
    } catch (caught) {
      setError(caught.message || 'Could not delete application.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishScheme({ scheme, cycle }) {
    setError('');
    setNotice('');
    const result = await api.publishScheme(scheme);
    let message = result.created
      ? `Published ${scheme.code}@${scheme.version}.`
      : `${scheme.code}@${scheme.version} already exists with identical configuration.`;
    if (cycle) {
      await api.createCycle(cycle);
      message += ` Opened cycle ${cycle.id}.`;
    }
    setShowBuilder(false);
    setNotice(message);
    setSchemesData(await api.listSchemes());
  }

  async function handleCreateCycle(event) {
    event.preventDefault();
    if (!cycleFormFor) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const id = cycleDraft.id.trim() || `${cycleFormFor.code}-${cycleDraft.year}-${String(Number(cycleDraft.year) + 1).slice(-2)}`;
      await api.createCycle({
        id,
        schemeCode: cycleFormFor.code,
        schemeVersion: cycleFormFor.version,
        year: Number(cycleDraft.year),
        status: cycleDraft.status,
        opensOn: cycleDraft.opensOn,
        closesOn: cycleDraft.closesOn,
        ageAsOfDate: cycleDraft.ageAsOfDate,
        ...(Number(cycleDraft.seats) > 0 ? { quota: { demoOnly: true, seats: Number(cycleDraft.seats) } } : {})
      });
      setCycleFormFor(null);
      setNotice(`Created cycle ${id} for ${cycleFormFor.code}@${cycleFormFor.version}.`);
      setSchemesData(await api.listSchemes());
    } catch (caught) {
      setError(caught.message || 'Could not create cycle.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCycleTransition(cycle, nextStatus) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.setCycleStatus(cycle.id, nextStatus);
      setNotice(`Cycle ${cycle.id} is now ${nextStatus}.`);
      setSchemesData(await api.listSchemes());
    } catch (caught) {
      setError(caught.message || 'Could not update cycle status.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateUser(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const created = await api.createUser(newUser);
      setNewUser({ name: '', email: '', password: '', role: 'OFFICER' });
      setNotice(`Created ${roleLabel(created.role)} account for ${created.email}.`);
      setUsers(await api.listUsers());
    } catch (caught) {
      setError(caught.message || 'Could not create user.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateUser(target, patch) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateUser(target.id, patch);
      setUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setNotice(`Updated ${updated.email}.`);
    } catch (caught) {
      setError(caught.message || 'Could not update user.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-page space-y-6">
      <PageHeader
        title={(
          <span className="inline-flex items-center gap-2.5">
            <Shield aria-hidden="true" className="size-6 text-primary" />
            <span>Admin console</span>
          </span>
        )}
        description="Manage applications, scholarship schemes and cycles, staff/applicant accounts, and the audit log."
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={loadActiveTab} disabled={loading || busy}>
              <RefreshCw className="size-4" aria-hidden="true" />Refresh
            </Button>
            <Link to="/officer/review" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Review queue</Link>
          </div>
        )}
      />

      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2 border-b border-line pb-2">
        {TABS.map(([id, label]) => {
          const selected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(id)}
              className={cx(
                'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
                selected
                  ? 'bg-primary text-white'
                  : 'bg-surface-muted text-ink hover:bg-line'
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {notice ? <Alert tone="success" role="status">{notice}</Alert> : null}
      {error ? <Alert tone="error" role="alert">{error}</Alert> : null}

      {activeTab === 'applications' ? (
        <section aria-label="All applications" className="space-y-4">
          <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
            <Field id="admin-app-scheme" label="Filter by scheme">
              <Select value={appFilterScheme} onChange={(e) => setAppFilterScheme(e.target.value)}>
                <option value="">All schemes</option>
                {availableSchemeCodes.map((code) => <option key={code} value={code}>{code}</option>)}
              </Select>
            </Field>
            <Field id="admin-app-status" label="Filter by status">
              <Select value={appFilterStatus} onChange={(e) => setAppFilterStatus(e.target.value)}>
                <option value="">All statuses (including drafts)</option>
                {APP_STATUSES.map((st) => <option key={st} value={st}>{STATUS_INFO[st]?.label ?? st}</option>)}
              </Select>
            </Field>
          </div>

          {loading ? <LoadingState label="Loading applications…" /> : null}
          {!loading && applications.length === 0 ? (
            <EmptyState title="No applications match these filters." />
          ) : null}
          {!loading && applications.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <Table caption="All applications">
                <thead>
                  <tr>
                    <Th>Application</Th>
                    <Th>Applicant</Th>
                    <Th>Scheme &amp; cycle</Th>
                    <Th>Status</Th>
                    <Th>Updated</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {applications.map((app) => (
                    <tr key={app.id}>
                      <Td className="font-mono text-sm">{app.id}</Td>
                      <Td>
                        {app.applicantName ? (
                          <div>
                            <p className="font-medium text-ink">{app.applicantName}</p>
                            <p className="text-xs text-ink-muted">{app.applicantEmail}</p>
                          </div>
                        ) : <span className="font-mono text-xs text-ink-muted">{app.ownerId}</span>}
                      </Td>
                      <Td>
                        <p className="font-medium text-ink">{app.schemeCode}</p>
                        <p className="text-xs text-ink-muted">{app.cycleId} · {app.schemeVersion}</p>
                      </Td>
                      <Td><StatusBadge status={app.status} /></Td>
                      <Td className="text-sm text-ink-muted">{formatDateTime(app.updatedAt)}</Td>
                      <Td>
                        <div className="flex flex-wrap gap-2">
                          {app.status !== 'DRAFT' ? (
                            <Link
                              to={`/officer/review?schemeCode=${encodeURIComponent(app.schemeCode)}&status=${encodeURIComponent(app.status)}`}
                              className={cx(linkStyles, 'text-sm')}
                            >
                              Open in queue
                            </Link>
                          ) : null}
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() => setDeleteTarget(app)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />Delete
                          </Button>
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'schemes' ? (
        <section aria-label="Schemes and cycles" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-ink">Scholarship schemes &amp; versions</h2>
              <p className="text-sm text-ink-muted">Add new scholarships or publish a new version of an existing scheme.</p>
            </div>
            {!showBuilder ? (
              <Button onClick={() => setShowBuilder(true)}>
                <Plus className="size-4" aria-hidden="true" />Add new scholarship
              </Button>
            ) : null}
          </div>

          {showBuilder ? (
            <SchemeBuilder
              defaultDemoLabel={schemesData?.metadata?.defaultDemoLabel}
              onPublish={handlePublishScheme}
              onCancel={() => setShowBuilder(false)}
            />
          ) : null}

          {loading && !schemesData ? <LoadingState label="Loading schemes…" /> : null}
          {schemesData ? (
            <>
              <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                <Table caption="Published scheme versions">
                  <thead>
                    <tr>
                      <Th>Code</Th>
                      <Th>Name</Th>
                      <Th>Version</Th>
                      <Th>Merit strategy</Th>
                      <Th>Actions</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {schemesData.schemes.map((scheme) => (
                      <tr key={`${scheme.code}@${scheme.version}`}>
                        <Td className="font-mono font-semibold">{scheme.code}</Td>
                        <Td>
                          <p className="font-medium text-ink">{scheme.name}</p>
                          <p className="text-xs text-ink-muted">{scheme.documentRequirements?.length ?? 0} documents configured</p>
                        </Td>
                        <Td className="font-mono text-sm">{scheme.version}</Td>
                        <Td className="text-sm text-ink-muted">{scheme.meritStrategy?.description || scheme.meritStrategy?.id}</Td>
                        <Td>
                          <div className="flex flex-wrap gap-2">
                            <Link to={`/schemes/${encodeURIComponent(scheme.code)}`} className={cx(linkStyles, 'text-sm')}>View</Link>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                setCycleFormFor(scheme);
                                setCycleDraft((prev) => ({
                                  ...prev,
                                  id: `${scheme.code}-${prev.year}-${String(Number(prev.year) + 1).slice(-2)}`
                                }));
                              }}
                            >
                              New cycle
                            </Button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>

              <div className="space-y-3">
                <h2 className="text-xl font-semibold text-ink">Application cycles</h2>
                <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                  <Table caption="Application cycles">
                    <thead>
                      <tr>
                        <Th>Cycle ID</Th>
                        <Th>Scheme &amp; version</Th>
                        <Th>Window</Th>
                        <Th>Status</Th>
                        <Th>Actions</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {schemesData.cycles.map((cycle) => (
                        <tr key={cycle.id}>
                          <Td className="font-mono text-sm font-semibold">{cycle.id}</Td>
                          <Td>{cycle.schemeCode} · <span className="font-mono text-xs">{cycle.schemeVersion}</span></Td>
                          <Td className="text-sm text-ink-muted">
                            {cycle.opensOn} to {cycle.closesOn} (age as of {cycle.ageAsOfDate})
                          </Td>
                          <Td><Tag tone={CYCLE_TONES[cycle.status] ?? 'neutral'}>{cycle.status}</Tag></Td>
                          <Td>
                            {cycle.status === 'UPCOMING' ? (
                              <Button size="sm" variant="secondary" disabled={busy} onClick={() => handleCycleTransition(cycle, 'OPEN')}>
                                Open cycle
                              </Button>
                            ) : null}
                            {cycle.status === 'OPEN' ? (
                              <Button size="sm" variant="secondary" disabled={busy} onClick={() => handleCycleTransition(cycle, 'CLOSED')}>
                                Close cycle
                              </Button>
                            ) : null}
                            {cycle.status === 'CLOSED' ? <span className="text-xs text-ink-muted">Closed</span> : null}
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'users' ? (
        <section aria-label="Users and roles" className="space-y-6">
          <form onSubmit={handleCreateUser} className="space-y-4 rounded-xl border border-line bg-surface p-5">
            <div>
              <h2 className="text-lg font-semibold text-ink">Create user account</h2>
              <p className="text-sm text-ink-muted">Provision new Officer or Admin accounts (public sign-up only creates Applicants).</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field id="new-user-name" label="Full name">
                <Input value={newUser.name} onChange={(e) => setNewUser((prev) => ({ ...prev, name: e.target.value }))} required />
              </Field>
              <Field id="new-user-email" label="Email">
                <Input type="email" value={newUser.email} onChange={(e) => setNewUser((prev) => ({ ...prev, email: e.target.value }))} required />
              </Field>
              <Field id="new-user-password" label="Temporary password" hint="At least 8 characters">
                <Input type="password" minLength={8} value={newUser.password} onChange={(e) => setNewUser((prev) => ({ ...prev, password: e.target.value }))} required />
              </Field>
              <Field id="new-user-role" label="Role">
                <Select value={newUser.role} onChange={(e) => setNewUser((prev) => ({ ...prev, role: e.target.value }))}>
                  <option value="OFFICER">Officer</option>
                  <option value="ADMIN">Admin</option>
                  <option value="APPLICANT">Applicant</option>
                </Select>
              </Field>
            </div>
            <Button type="submit" disabled={busy}>Create account</Button>
          </form>

          {loading ? <LoadingState label="Loading users…" /> : null}
          {!loading && users.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <Table caption="Registered users">
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Email</Th>
                    <Th>Role</Th>
                    <Th>Status</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((entry) => {
                    const isSelf = String(entry.id) === String(currentUser?.id);
                    return (
                      <tr key={entry.id}>
                        <Td className="font-medium text-ink">
                          {entry.name} {isSelf ? <span className="text-xs text-ink-muted">(you)</span> : null}
                        </Td>
                        <Td className="text-sm text-ink-muted">{entry.email}</Td>
                        <Td>
                          <Select
                            aria-label={`Role for ${entry.email}`}
                            value={entry.role}
                            disabled={busy || isSelf}
                            onChange={(e) => handleUpdateUser(entry, { role: e.target.value })}
                            className="w-auto"
                          >
                            <option value="APPLICANT">Applicant</option>
                            <option value="OFFICER">Officer</option>
                            <option value="ADMIN">Admin</option>
                          </Select>
                        </Td>
                        <Td>
                          <Tag tone={entry.status === 'ACTIVE' ? 'success' : 'warning'}>{entry.status}</Tag>
                        </Td>
                        <Td>
                          <Button
                            size="sm"
                            variant={entry.status === 'ACTIVE' ? 'secondary' : 'primary'}
                            disabled={busy || isSelf}
                            onClick={() => handleUpdateUser(entry, { status: entry.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' })}
                          >
                            {entry.status === 'ACTIVE' ? 'Disable' : 'Activate'}
                          </Button>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          ) : null}
        </section>
      ) : null}

      {activeTab === 'audit' ? (
        <section aria-label="Audit log" className="space-y-4">
          <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
            <Field id="audit-entity" label="Entity type">
              <Select value={auditEntityType} onChange={(e) => setAuditEntityType(e.target.value)}>
                <option value="">All entities</option>
                {['APPLICATION', 'DOCUMENT', 'DEFICIENCY', 'REVIEW', 'SCHEME', 'CYCLE', 'USER'].map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </Select>
            </Field>
            <Field id="audit-role" label="Actor role">
              <Select value={auditActorRole} onChange={(e) => setAuditActorRole(e.target.value)}>
                <option value="">All roles</option>
                {['ADMIN', 'OFFICER', 'APPLICANT', 'SYSTEM'].map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </Select>
            </Field>
          </div>

          {loading ? <LoadingState label="Loading audit events…" /> : null}
          {!loading && auditEvents.length === 0 ? <EmptyState title="No audit events match these filters." /> : null}
          {!loading && auditEvents.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <Table caption="Audit trail">
                <thead>
                  <tr>
                    <Th>Time</Th>
                    <Th>Actor</Th>
                    <Th>Action</Th>
                    <Th>Entity</Th>
                    <Th>Changed fields</Th>
                  </tr>
                </thead>
                <tbody>
                  {auditEvents.map((event, index) => (
                    <tr key={event.id || `${event.occurredAt}-${index}`}>
                      <Td className="whitespace-nowrap text-xs text-ink-muted">{formatDateTime(event.occurredAt)}</Td>
                      <Td className="text-sm">
                        <Tag tone="neutral">{event.actorRole}</Tag>
                        <span className="ml-2 font-mono text-xs text-ink-muted">{event.actorId}</span>
                      </Td>
                      <Td className="font-mono text-xs font-semibold">{event.action}</Td>
                      <Td className="text-xs">
                        <span className="font-medium">{event.entityType}</span> · <span className="font-mono text-ink-muted">{event.entityId}</span>
                      </Td>
                      <Td className="text-xs text-ink-muted">{(event.changedFields || []).join(', ') || '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          ) : null}
        </section>
      ) : null}

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this application?"
        description="This permanently removes the application, uploaded files, OCR records, AI analyses, and review history. An audit event is kept."
        actions={(
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" disabled={busy} onClick={handleDeleteApplication}>Yes, delete permanently</Button>
          </>
        )}
      >
        {deleteTarget ? (
          <p className="text-sm text-ink">
            <span className="font-mono font-semibold">{deleteTarget.id}</span> · {deleteTarget.schemeCode} ({deleteTarget.status})
          </p>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(cycleFormFor)}
        onClose={() => setCycleFormFor(null)}
        title={cycleFormFor ? `Create cycle for ${cycleFormFor.code}@${cycleFormFor.version}` : 'Create cycle'}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setCycleFormFor(null)}>Cancel</Button>
            <Button type="submit" form="admin-cycle-form" disabled={busy}>Create cycle</Button>
          </>
        )}
      >
        <form id="admin-cycle-form" onSubmit={handleCreateCycle} className="space-y-3">
          <Field label="Cycle ID">
            <Input value={cycleDraft.id} onChange={(e) => setCycleDraft((p) => ({ ...p, id: e.target.value }))} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Year">
              <Input type="number" value={cycleDraft.year} onChange={(e) => setCycleDraft((p) => ({ ...p, year: e.target.value }))} required />
            </Field>
            <Field label="Status">
              <Select value={cycleDraft.status} onChange={(e) => setCycleDraft((p) => ({ ...p, status: e.target.value }))}>
                <option value="OPEN">OPEN</option>
                <option value="UPCOMING">UPCOMING</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Opens on">
              <Input type="date" value={cycleDraft.opensOn} onChange={(e) => setCycleDraft((p) => ({ ...p, opensOn: e.target.value }))} required />
            </Field>
            <Field label="Closes on">
              <Input type="date" value={cycleDraft.closesOn} onChange={(e) => setCycleDraft((p) => ({ ...p, closesOn: e.target.value }))} required />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Age as of">
              <Input type="date" value={cycleDraft.ageAsOfDate} onChange={(e) => setCycleDraft((p) => ({ ...p, ageAsOfDate: e.target.value }))} required />
            </Field>
            <Field label="Seats" optional>
              <Input type="number" min={1} value={cycleDraft.seats} onChange={(e) => setCycleDraft((p) => ({ ...p, seats: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
