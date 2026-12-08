// Live evaluation run against the configured provider (PROJECT-CONTEXT §10A evaluation gate).
// Usage (from server/): node src/modules/ai/evaluation/runs/cli.js [--write]
// Needs AI_ENABLED=true, AI_PROVIDER, AI_MODEL and AI_API_KEY in the repo-root .env. Synthetic cases only.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { env } from '../../../../config/env.js';
import { createProviderFromEnv } from '../../providers/index.js';
import { runEvaluation } from './runEvaluation.js';

const provider = createProviderFromEnv(env);
if (!provider) {
  console.error('AI is not configured: set AI_ENABLED=true, AI_PROVIDER, AI_MODEL and AI_API_KEY in the repo-root .env. Nothing was run.');
  process.exit(2);
}
const paceArg = process.argv.find((arg) => arg.startsWith('--pace-ms='));
const paceIndex = process.argv.indexOf('--pace-ms');
const rawPace = paceArg ? paceArg.split('=')[1] : paceIndex >= 0 ? process.argv[paceIndex + 1] : null;
const paceMs = rawPace == null ? 0 : Number(rawPace);
if (!Number.isFinite(paceMs) || paceMs < 0) {
  console.error('Invalid --pace-ms value; expected a non-negative number of milliseconds.');
  process.exit(2);
}

const suite = JSON.parse(readFileSync(new URL('../cases/eval-suite.json', import.meta.url), 'utf8'));
const result = await runEvaluation({ suite, provider, mode: 'LIVE', timeoutMs: env.aiTimeoutMs, paceMs });

console.log(`LIVE evaluation: provider=${result.provider} model=${result.model} suite=v${result.suiteVersion} at ${result.ranAt}`);
for (const c of result.cases) {
  const failed = (c.checks || []).filter((k) => !k.pass).map((k) => k.name).join(',');
  console.log(`${c.status.padEnd(12)} ${c.id.padEnd(22)} ${c.latencyMs != null ? `${c.latencyMs}ms`.padStart(7) : ''.padStart(7)} tokens=${c.usage?.totalTokens ?? '-'} ${c.errorCode || failed}`);
}
console.log(`Totals: ${JSON.stringify(result.totals)} (NOT_RUN_LIVE cases are covered by offline tests, not counted as passes)`);

if (process.argv.includes('--write')) {
  const dir = new URL('./results/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  const file = new URL(`${result.ranAt.replace(/[:.]/g, '-')}-${result.model.replace(/[^A-Za-z0-9-]/g, '_')}.json`, dir);
  writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`Wrote ${file.pathname}`);
}
process.exitCode = result.totals.FAIL + result.totals.ERROR > 0 ? 1 : 0;
