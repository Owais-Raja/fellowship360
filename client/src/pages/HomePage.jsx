import { useQuery } from '@tanstack/react-query';
import { getHealth } from '../api/client.js';

export function HomePage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    retry: false
  });

  const health = data?.data;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-2xl font-bold text-slate-900">
          TribalScholar AI — Scholarship Scrutiny Prototype
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Unified applicant and officer workspace for NFST and NOS schemes with versioned rules,
          document versioning, OCR evidence extraction, and bounded read-only AI guidance.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">API Starter Status</h2>
        {isLoading && <p className="mt-2 text-sm text-slate-500">Checking API health...</p>}
        {isError && (
          <p className="mt-2 text-sm text-rose-700">
            API unreachable: {error?.message || 'Unknown error'}
          </p>
        )}
        {health && (
          <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
            <div className="rounded bg-slate-50 p-3 border border-slate-200">
              <dt className="text-slate-500">Service</dt>
              <dd className="font-medium text-slate-900">
                {health.service} ({health.status})
              </dd>
            </div>
            <div className="rounded bg-slate-50 p-3 border border-slate-200">
              <dt className="text-slate-500">Database</dt>
              <dd className="font-medium text-slate-900">
                {health.db?.connected ? 'Connected' : health.db?.configured ? 'Configured' : 'Fixture mode (not configured)'}
              </dd>
            </div>
            <div className="rounded bg-slate-50 p-3 border border-slate-200">
              <dt className="text-slate-500">AI Provider</dt>
              <dd className="font-medium text-slate-900">
                {health.ai?.provider} ({health.ai?.enabled ? 'enabled' : 'disabled / fixture'})
              </dd>
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
