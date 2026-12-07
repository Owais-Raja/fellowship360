# Demo scenarios and seed (M6, Member 5)

Status: **D3. The installer is built and tested. It is not yet called from `server/scripts/seed.js` (lead-owned).**

All data is synthetic: fictional applicants (`@example.test`), generated or clearly marked test images.

## What it installs

`seedDemoApplications()` creates the 15 cases in `scenarios.js` (NFST a–i, NOS a–f) as real application and document records, together with their files:

- applicants (`applicant.a@example.test` … `applicant.o@example.test`), created once with one shared demo password;
- one application per case, with a timeline, revision, declared data, the stored eligibility result (once submitted) and any deficiency;
- every document version, each with its own file in `UPLOAD_DIR` (a replacement never inherits the earlier version's status).

Marksheets use Member 3's test images, so a live OCR run gives the answer the matrix promises: `marksheet-a-clean.png` (74%) for Applicant A, `marksheet-b-mismatch.png` (72%) for Applicant B (declares 78), and the blurred one for the unreadable case. Other documents are plain placeholder images with no text.

## Safety rules (from the D3 brief)

| Rule | How |
|---|---|
| Exact approved database name | Refuses unless the name matches `tribalscholar_(dev_*\|integration\|demo)` **and** equals `SEED_CONFIRM_DB` (same policy as `seed.js`) |
| Files and records together | Per application, files are written first. If the database write fails, those files are removed again |
| Files match the database | The upload folder holds `.seed-manifest.json` naming its database. A different database is refused, so records and files cannot be mismatched |
| Never destructive | Only adds. An application that already exists for the same applicant, scheme and cycle is left untouched, so reruns are safe. **Resetting stays with the lead** |
| Honest AI/OCR labels | No AI report and no OCR result is seeded. They come from live runs |

## Lead: wiring into `scripts/seed.js`

After the existing users and schemes steps:

```js
import { createApplicationsModule, createDiskStorage } from '../src/modules/applications/index.js';
import { User } from '../src/modules/auth/User.js';
import { appendAudit } from '../src/modules/audit/audit.js';
import { createDiskManifest, createMongooseDemoUsers, loadSyntheticFiles, seedDemoApplications } from '../src/modules/demo/index.js';

const schemesModule = createSchemesModule({ db: mongoose });
const applications = createApplicationsModule({ db: mongoose, env, schemes: schemesModule.service });
await applications.initialize();
const summary = await seedDemoApplications({
  databaseName: targetDb,
  confirmDb: env.seedConfirmDb,
  repository: applications.repository,
  storage: createDiskStorage({ rootDir: env.uploadDir }),
  schemes: schemesModule.service,
  users: createMongooseDemoUsers({ User, connection: mongoose.connection, appendAudit, applicantPassword: env.seedApplicantPassword }),
  files: await loadSyntheticFiles(),
  manifest: createDiskManifest(env.uploadDir),
  log: console.log
});
console.log(`[seed] Applications: ${summary.created.length} created, ${summary.skipped.length} unchanged; ${summary.files} files.`);
```

**Needs from the lead:**

1. A new setting `SEED_APPLICANT_PASSWORD` (12–72 bytes) in `env.js` and `.env.example`, as for the officer and admin. Quote the value in `.env` if it contains `#`.
2. Approval of `server/src/modules/demo/` as the seed module path.
3. The audit action list is closed, so seeded applications leave no audit event. Applicants do (`DEMO_USER_SEEDED`). If you want one per application, add an action such as `DEMO_APPLICATION_SEEDED`.

## Not installed yet (returned in `notIncluded`)

- **Confirmed merit inputs and review notes** (the `confirmedInputs` and `merit` rows in `scenarios.js`) belong to M5's review module, which is not merged. Until then, merit rankings cannot be demonstrated from the seed.
- **OCR extractions:** run OCR on the seeded documents. The "live demo" case `nfst-b-mismatch` is a DRAFT precisely so OCR runs live.
- **AI reports:** the mock reports in `client/src/features/ai/mocks` are for panel development only.
- **Prompt-injection marksheet image:** `nfst-f-injection` currently gets a text-free placeholder marksheet. A rendered image containing the injection text is a later demo-asset task.

## Checks

- `tests/seedApplications.test.js` (20): guards, timelines, files and records match, versions, repeatability, rollback, manifest, and officer/applicant dashboard counts computed from the seeded records equal the published examples.
- `tests/seedApplications.mongoose.test.js` (4): the same seed on a throwaway MongoDB replica set (strict schemas), read back through Member 2's real review and AI ports.
