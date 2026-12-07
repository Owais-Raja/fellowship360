// Dev-only preview of AiAnalysisPanel and EvidencePanel with synthetic fixtures.
// Plays the role of a parent screen: it chooses the data and logs each callback.
// Nothing is fetched, saved or sent.
import { useState } from 'react';
import { AiAnalysisPanel } from '../AiAnalysisPanel.jsx';
import { deriveAiPanelState } from '../panelContract.js';
import { aiErrorFixtures, aiReportFixtures as F } from '../mocks/aiReportFixtures.js';
import { EvidencePanel } from '../../ocr/EvidencePanel.jsx';
import { extractionFixtures } from '../../ocr/mocks/extractionFixtures.js';

const toError = ({ status, body }) => ({ status, code: body.error.code, message: body.error.message, requestId: body.meta.requestId });

const AI_SCENARIOS = [
  { group: 'Officer', label: 'Idle (no report yet)', props: { audience: 'OFFICER' } },
  { group: 'Officer', label: 'Loading', props: { audience: 'OFFICER', isRunning: true } },
  { group: 'Officer', label: 'Mismatch 78 vs 72', props: { report: F.officerMismatch.data } },
  { group: 'Officer', label: 'Mismatch (cached)', props: { report: F.officerMismatchCached.data } },
  { group: 'Officer', label: 'Stale after replacement', props: { report: F.officerMismatchStale.data } },
  { group: 'Officer', label: 'Unreadable OCR', props: { report: F.officerUnreadableOcr.data } },
  { group: 'Officer', label: 'Rerun after replacement', props: { report: F.officerAfterReplacement.data } },
  { group: 'Officer', label: 'Prompt injection text', props: { report: F.officerPromptInjection.data } },
  { group: 'Applicant', label: 'Idle (no check yet)', props: { audience: 'APPLICANT' } },
  { group: 'Applicant', label: 'Clean application', props: { report: F.applicantClean.data } },
  { group: 'Applicant', label: 'Missing income certificate', props: { report: F.applicantMissingDocument.data } },
  { group: 'Failures', label: 'Rate limited (429)', props: { audience: 'OFFICER', error: toError(aiErrorFixtures.rateLimited) } },
  { group: 'Failures', label: 'Unavailable (503)', props: { audience: 'OFFICER', error: toError(aiErrorFixtures.unavailable) } },
  { group: 'Failures', label: 'Disabled (503)', props: { audience: 'OFFICER', error: toError(aiErrorFixtures.disabled) } },
  { group: 'Failures', label: 'Timeout (504)', props: { audience: 'OFFICER', error: toError(aiErrorFixtures.timeout) } },
  { group: 'Failures', label: 'Invalid output (503)', props: { audience: 'OFFICER', error: toError(aiErrorFixtures.invalidOutput) } },
  { group: 'Failures', label: 'Source changed (409)', props: { audience: 'OFFICER', error: toError(aiErrorFixtures.sourceChanged) } }
];

const GROUPS = ['Officer', 'Applicant', 'Failures'];

export function PanelPreview() {
  const [tab, setTab] = useState('ai');
  const [selected, setSelected] = useState(2);
  const [log, setLog] = useState([]);
  const record = (name, detail) => setLog((entries) => [{ name, detail: detail ? JSON.stringify(detail) : '', at: new Date().toLocaleTimeString() }, ...entries].slice(0, 12));

  const scenario = AI_SCENARIOS[selected];
  const { report = null, error = null, isRunning = false, audience } = scenario.props;
  const state = deriveAiPanelState({ report, error, isRunning });
  const officerScreen = (report?.audience ?? audience) === 'OFFICER';

  return (
    <div className="min-h-screen">
      <div className="border-b border-violet-200 bg-violet-50 px-4 py-2 text-center text-xs font-medium text-violet-900">
        M6 component preview — synthetic fixtures only. Not part of the application; nothing is fetched, saved or sent.
      </div>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <h1 className="text-lg font-semibold">TribalScholar AI · Panel preview</h1>
          <nav className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium" aria-label="Panels">
            {[['ai', 'AI analysis panel'], ['evidence', 'Evidence panel']].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-md px-3 py-1.5 ${tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {tab === 'ai' ? (
          <div className="grid gap-6 lg:grid-cols-[14rem_1fr_16rem]">
            <aside className="space-y-4" aria-label="Scenarios">
              {GROUPS.map((group) => (
                <div key={group}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</p>
                  <ul className="space-y-0.5">
                    {AI_SCENARIOS.map((item, index) => item.group === group ? (
                      <li key={item.label}>
                        <button
                          type="button"
                          onClick={() => setSelected(index)}
                          aria-current={index === selected}
                          className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${index === selected ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200'}`}
                        >
                          {item.label}
                        </button>
                      </li>
                    ) : null)}
                  </ul>
                </div>
              ))}
            </aside>

            <div className="min-w-0 space-y-2">
              <p className="text-xs text-slate-500">State: <span className="font-mono font-semibold text-slate-800">{state}</span></p>
              <AiAnalysisPanel
                key={selected}
                report={report}
                state={state}
                error={error}
                audience={audience}
                onRun={() => record('onRun')}
                onRetry={() => record('onRetry')}
                onUseDraft={officerScreen ? (draft) => record('onUseDraft', draft) : undefined}
                onOpenTarget={(target) => record('onOpenTarget', target)}
              />
            </div>

            <CallbackLog log={log} onClear={() => setLog([])} />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
            <div className="grid gap-6 md:grid-cols-2">
              {Object.entries(extractionFixtures).map(([key, fixture]) => (
                <div key={key} className="min-w-0 space-y-2">
                  <p className="font-mono text-xs text-slate-500">{key}</p>
                  <EvidencePanel document={fixture.document} extraction={fixture.extraction} declared={fixture.declared} onRetry={() => record('onRetry', { fixture: key })} />
                </div>
              ))}
            </div>
            <CallbackLog log={log} onClear={() => setLog([])} />
          </div>
        )}
      </main>
    </div>
  );
}

function CallbackLog({ log, onClear }) {
  return (
    <aside aria-label="Callback log" className="h-fit rounded-lg border border-slate-200 bg-white p-3 lg:sticky lg:top-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Callback log</h2>
        <button type="button" onClick={onClear} className="text-xs text-slate-600 underline">Clear</button>
      </div>
      <p className="mt-1 text-xs text-slate-500">Panels only call these. A real parent screen decides what happens next.</p>
      {log.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">No callbacks yet. Click a button in a panel.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {log.map((entry, index) => (
            <li key={index} className="rounded bg-slate-50 p-2 text-xs ring-1 ring-inset ring-slate-200">
              <span className="font-mono font-semibold text-slate-800">{entry.name}</span>
              <span className="float-right text-slate-400">{entry.at}</span>
              {entry.detail ? <p className="mt-1 break-all font-mono text-slate-600">{entry.detail}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
