# Merge guide: integrating feature branches into `dev`

**Audience:** the lead and any teammate who merges or rebases a feature branch.
**Last checked:** 2026-12-06 against `origin/dev` at `0f0dde5`. Re-check the branch table before you merge, because it goes out of date quickly.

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

| Branch | Ahead / behind `dev` | Status | Action |
|---|---|---|---|
| `feature/m1-starter-contracts` | 0 / 3 | Already merged into `dev` | Delete when the lead agrees |
| `feature/m1-schemes-rules` | 6 / 4 | **Stale.** Its content was integrated into `dev` (from `ac595ee`) with later fixes. A trial merge gives **10 conflicts** | **Do not merge.** For new M2 changes, branch again from `dev` |
| `feature/m5-review-contracts` | 7 / 0 | Ready for review | Merges cleanly |
| `feature/m4-ocr-ai-spike` | 2 / 0 | PR #12, ready for review | Merges cleanly |
| `feature/m4-ocr-worker-ai-endpoints` | stacked on #12 | Ready for review (O2–O5) | **Merge #12 first.** The PR diff then shrinks to O2–O5 only. New files only; no shared files changed |
| M3 applications/documents (#8), M6 panels (#10) | none | No branch pushed yet | M4 and M5 depend on M3's ports; see `docs/m4-ocr-ai-handoff.md` §3 |

**Trial merge, actually run:** `origin/dev` + `feature/m5-review-contracts` + `feature/m4-ocr-ai-spike`, in **either order**, produced no conflicts. On the merged result, `npm ci && npm run lint && npm test && npm run build` passed:
- server Vitest: 85 tests;
- M2 node tests: 196;
- M5 node tests: 18;
- client: 54;
- lint: 0 errors (2 existing warnings);
- build: exit 0.

## 3. Files where conflicts happen, and how to resolve them

Most conflicts come from a few shared files. Coordinate on these with the lead before editing.

| File | Why it conflicts | How to resolve |
|---|---|---|
| `server/package.json` → `scripts.test` | Each module that uses `node --test` appends a runner (`test:schemes`, `test:review`, …) | **Keep every runner.** Join them with `&&`, for example `vitest run && npm run test:schemes && npm run test:review`. Never drop another module's script |
| `server/vitest.config.js` → `exclude` | Modules running under `node --test` exclude themselves from Vitest | Union of all entries. Vitest tests (`*.test.js` under `src/modules/{ocr,ai}`) must **not** be excluded |
| `package-lock.json` | Any dependency change | Do not hand-edit. Take `dev`'s version, then run `npm install` on the merged tree and commit the result. Dependency changes go through the lead |
| `README.md` | Each PR adds a status section | Keep all sections, ordered by module. Put long module notes in `docs/` or the module README and link to them |
| `docs/openapi.yaml` | Every module adds paths/schemas | Lead-owned. Propose snippets in your PR description or module doc; the lead applies them in one place |
| `server/src/shared/enums.js` | New central enums | Add, never rename or reorder existing values. Application, document and OCR statuses stay separate |
| `server/src/routes/index.js` | Route registration | Lead-owned; one line per module router |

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

## 5. Notes for whoever merges M4 (`feature/m4-ocr-ai-spike`, then `feature/m4-ocr-worker-ai-endpoints`)

- Merge order: #12 (O1), then the O2–O5 PR. Then the lead adds the mount and startup lines from `docs/m4-ocr-ai-handoff.md` §2 to the shared `routes/index.js` and `server.js`. M4 does not edit those files.
- The OCR/AI Mongo repository tests start their own throwaway `mongodb-memory-server`, the same tool M2's tests use. They never touch `MONGODB_URI`.

- Adds new files only. It changes no shared file, manifest or lockfile.
- Its tests are Vitest files in `server/src/modules/ocr/tests` and `server/src/modules/ai/tests`. They run offline; they neither start Tesseract nor call the network.
- The test in `ai/tests` imports the lead's `analyseSnapshot` and M2's `schemes/index.js`. If either changes its exports, re-run `npx vitest run src/modules/ai/tests`. If M2 changes rule IDs or outcomes, regenerate the fixtures with `node src/modules/ai/snapshots/fixtures/generate-snapshot-fixtures.js`.
- Open contract questions, especially **NFST `academics.pgPercent` vs `academics.qualifyingPercent`**, are in `docs/m4-o1-ocr-ai-contracts.md` §5. Settle them before M3 (applications) and M4 (O2/O3) land code that depends on them.
