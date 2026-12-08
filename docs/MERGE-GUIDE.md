# Merge guide: integrating feature branches into `dev`

**Audience:** the lead and any teammate who merges or rebases a feature branch.
**Last checked:** 2026-12-08 against `origin/dev` at `9827a76`. Re-check `git branch -a` and `git log` before you merge, because branch state changes quickly.

## 1. Branch rules (from PROJECT-CONTEXT.md §15)

- Name branches `feature/mN-short-description`, where `N` is the **module number** (M1 to M6), not the member number. Example: Member 3 owns M4, so the branch is `feature/m4-…`.
- Create each branch from the current `dev` and open its PR **into `dev`**. The lead promotes `dev` to `main` after smoke checks.
- Never push directly to `dev` or `main`. No force-pushes and no history rewrites on shared branches.
- One issue per PR, kept small. Member 1 reviews the lead's PRs; Member 3 reviews the analysis/provider interface.
- Done means reviewed, merged into `dev`, and acceptance checked.

| Module | Owner | Branch prefix | Owned paths |
|---|---|---|---|
| M1 | Lead | `feature/m1-` | `server/src/{config,db,middleware,shared,routes}`, `modules/auth`, `modules/audit`, `modules/ai/analysis`, `modules/ai/prompts`, `modules/ai/evaluation/cases`, root manifests, lockfile, CI, `docs/openapi.yaml` |
| M2 | Member 1 | `feature/m2-` | `server/src/modules/schemes`, `client/src/features/schemes` |
| M3 | Member 2 | `feature/m3-` | `modules/applications`, `modules/documents`, applicant screens |
| M4 | Member 3 | `feature/m4-` | `modules/ocr`, and under `modules/ai`: `providers`, `snapshots`, `routes`, `controllers`, `services`, `models`, `tests`, `evaluation/runs` |
| M5 | Member 4 | `feature/m5-` | `modules/review`, `client/src/features/review` |
| M6 | Member 5 | `feature/m6-` | Evidence/AI panels, dashboards, seed scenarios |

> Existing branch `feature/m1-schemes-rules` contains M2 work under an `m1` prefix. Name new M2 branches `feature/m2-…`.

## 2. Current branch status

All module PRs (`#1`, `#2`, `#12`–`#21`) are now merged into `dev` (`9827a76`), and all shared backend/client/seed entrypoints are wired (pending Lead mounting of `/dashboard` and `/officer/dashboard` plus passing `reviews` in `server/scripts/seed.js`).

| Branch | Status | Action |
|---|---|---|
| `feature/m1-starter-contracts` | Merged into `dev` | Safe to delete when the lead agrees |
| `feature/m1-schemes-rules` | **Stale.** Content integrated via PR #1 with later fixes | **Do not merge.** For new M2 changes, branch from `dev` |
| `feature/m4-ocr-ai-spike` (PR #12), `feature/m4-ocr-worker-ai-endpoints` (PR #13) | Merged into `dev` | Safe to delete; branch new M4 work from `dev` |
| `feature/m3-applications-core` (PR #14), `feature/m3-applicant-screens` (PR #16), `feature/m3-check-my-application` (PR #17) | Merged into `dev` | Safe to delete; branch new M3 work from `dev` |
| `feature/m6-panel-contract-fixtures` (PR #15), `feature/m6-demo-seed-applications` (PR #18), `feature/m6-d3-merit-inputs-dashboard-tests` (PR #19), `feature/m6-dashboard-screens` (PR #20), `feature/m6-demo-expected-counts` (PR #21) | Merged into `dev` (`9827a76`) | Safe to delete; branch new M6 work from `dev` |
| `feature/m5-review-contracts` (PR #2) | Synced, production adapter + M6 panel props added, merged into `dev` (`0adaced`) | Safe to delete; branch new M5 work from `dev` |

**Verified on `dev` (`9827a76`):** `npm run lint && npm test && npm run build` passes:
- server Vitest: `350` passed, `1` skipped (`ocr.worker.test.js` live Tesseract test requires `OCR_LIVE_TEST=1`) across 37 files;
- M2 `test:schemes`: `196` passed;
- M5 `test:review`: `22` passed;
- client Vitest: `258` passed across 25 files;
- lint: `0` errors (`2` pre-existing Fast Refresh warnings in `client/src/features/schemes/`);
- build: exit `0`.

## 3. Files where conflicts happen, and how to resolve them

Most conflicts come from a few shared files. Coordinate on these with the lead before editing.

| File | Why it conflicts | How to resolve |
|---|---|---|
| `server/package.json` → `scripts.test` | Each module that uses `node --test` appends a runner (`test:schemes`, `test:review`) | **Keep every runner.** Current chain: `vitest run && npm run test:schemes && npm run test:review`. Never drop another module's script |
| `server/vitest.config.js` → `exclude` | Modules running under `node --test` exclude themselves from Vitest | Keep the union (`src/modules/schemes/tests/**`, `src/modules/review/**`). Vitest tests (`*.test.js` under `src/modules/{ocr,ai,applications,demo,reports}`) must **not** be excluded |
| `package-lock.json` | Any dependency change | Do not hand-edit. Take `dev`'s version, then run `npm install` on the merged tree and commit the result. Dependency changes go through the lead |
| `README.md` | Each PR adds a status section | Keep all sections, ordered by module. Put long module notes in `docs/` or the module README and link to them |
| `docs/openapi.yaml` | Every module adds paths/schemas | Lead-owned. Propose snippets in your PR description or module doc; the lead applies them in one place |
| `server/src/shared/enums.js` | New central enums | Add, never rename or reorder existing values. Application, document and OCR statuses stay separate |
| `server/src/routes/index.js` | Route registration | Lead-owned; mounts `/auth`, `/schemes`, M3 (`/applications`, `/documents`), M4 (OCR/AI), M5 (`/officer`), and M6 (`/dashboard`) |

## 4. Steps to merge one branch safely

```bash
git fetch --all --prune
git switch feature/mN-your-branch
git merge origin/dev                 # merge (not rebase) so shared history is untouched
# resolve conflicts using section 3, then:
npm install                          # only if package.json/lockfile changed
npm run lint && npm test && npm run build
git push                             # the PR into dev updates
```

Before you approve a PR:
- CI (`.github/workflows/ci.yml`: `npm ci`, lint, test, build on Node 22) is green.
- The PR lists the commands actually run and their results, not assumed passes.
- The diff stays inside the author's owned paths, or the shared-file edits are agreed.
- No `.env`, credentials, uploads or real personal data are committed. Fixtures are synthetic.

## 5. Module verification & testing notes

- **MongoDB tests (`applications`, `ocr`, `ai`, `demo`):** repository contract tests start a throwaway `mongodb-memory-server` (replica set for transactions) and never touch `MONGODB_URI`.
- **OCR / AI offline tests:** Vitest files under `server/src/modules/ocr/tests` and `server/src/modules/ai/tests` run offline with stubbed recognizer/fetch.
  - Live Tesseract check: `cd server && OCR_LIVE_TEST=1 npx vitest run src/modules/ocr/tests/ocr.worker.test.js`
  - Live Groq eval (requires `AI_*` in `.env`): `cd server && node src/modules/ai/evaluation/runs/cli.js --write`
  - Snapshot fixtures regeneration (if M2 rule IDs or outcomes change): `cd server && node src/modules/ai/snapshots/fixtures/generate-snapshot-fixtures.js`
- **Review module (`M5`):** `server/src/modules/review/*.test.mjs` and `integration/routes.http.test.mjs` run via `npm run test:review --workspace=server` (`node --test`).
