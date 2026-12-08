# Demo checklist (M6, Member 5)

All data is synthetic. Passwords are never written here: they come from `SEED_OFFICER_PASSWORD`, `SEED_ADMIN_PASSWORD` and `SEED_APPLICANT_PASSWORD` in your private `.env`.

## 1. Fresh setup (before the demo)

| # | Step | Done when |
|---|---|---|
| 1 | `.env` has `MONGODB_URI`, `SEED_CONFIRM_DB` equal to the database name (`tribalscholar_dev_*`, `tribalscholar_integration` or `tribalscholar_demo`), and the three seed passwords (quote a value that contains `#`) | `npm run seed` does not refuse |
| 2 | `npm run seed` (lead's script) | Prints users, schemes, "Applications: 15 created" and 81 files |
| 3 | Run it a second time | "15 unchanged"; nothing added |
| 4 | Verify (below) | `ok: true`, no failures |
| 5 | `npm run dev`, open the app, sign in as the officer and as Applicant A | Both land on their pages |
| 6 | Internet, `AI_ENABLED=true` and the model key are set for the two live AI buttons | See section 4 |

Never reset the integration or demo database yourself: the lead alone resets it. This seed only adds.

## 2. Expected counts (from `expectedCounts.js`)

| What | Expected |
|---|---|
| Applicants / applications | 15 / 15 (NFST 9, NOS 6) |
| By status | Draft 2, Submitted 1, Resubmitted 1, Under review 2, Needs correction 1, Approved 7, Rejected 1 |
| Documents / stored files | 80 / 81 (one file per version; the replaced marksheet adds one) |
| Corrections | 1 open, 1 responded |
| Officer dashboard | 13 cases (drafts are not counted): Submitted 1, Resubmitted 1, Under review 2, Needs correction 1, Approved 7, Rejected 1 |
| Applicant C dashboard | 1 application, 1 correction waiting |
| Merit ranks | NFST: A and G tie at 1, H is excluded (no confirmed input). NOS: J = 1, K and L tie at 2, M = 4, O is excluded (not approved) |

Check the database against these numbers, read-only:

```js
import { verifySeed } from './src/modules/demo/index.js';
const report = await verifySeed({ repository: applications.repository, ownerIdOf, countFiles, reviews });
console.log(report.ok, report.failures);
```

## 3. Five-minute script and where each step lives

| Time | Step | Account and case | Notes |
|---|---|---|---|
| 0:00 | Problem and scope | none | |
| 0:35 | Applicant clicks **Check my application**, then submits | `applicant.b@example.test` (nfst-b, a DRAFT: declares 78, marksheet reads 72) | Live AI. Run OCR on the marksheet first |
| 1:20 | Officer clicks **Analyse application** | `officer.demo@example.test`; open `applicant.b`'s case after submit | Live AI. Show the mismatch and the editable draft |
| 2:05 | Request correction; applicant replaces the marksheet and resubmits | Prepared: nfst-d (`applicant.d@example.test`) already shows the resubmitted state | The replacement is a new version, not yet verified |
| 2:45 | Officer verifies the current version; scrutiny approval | nfst-d, or nfst-a (`applicant.a@example.test`, approved) | An older version never counts |
| 3:30 | Merit reasoning; NOS difference | NFST ties (A, G), exclusion (H); NOS (J to O) | Ranking preview only: not an award |
| 4:15 | Dashboard | officer dashboard; `applicant.c@example.test` shows 1 correction | Needs the lead's dashboard routes |

Spare cases: nfst-c (open correction), nfst-e (unreadable marksheet: manual review), nfst-f (prompt-injection test), nos-e (missing income certificate), nos-f (rejected).

## 4. What is live, and what is a fallback (say so honestly)

- **Seeded, real data:** the 15 applications, their documents and files, and the confirmed merit inputs.
- **Not seeded on purpose:** OCR results and AI reports. Run OCR and both AI buttons live; nothing is pre-filled.
- **Fixture or recorded output** (the mock reports in `client/src/features/ai/mocks`, a recorded run, or the preprocessed OCR image) is a **fallback**. Say "fallback" out loud. The panel labels fixture reports "Fixture — not live AI output". A recording is not proof that live AI works.
- If live AI fails during the demo, say so, show the manual review continuing, and show the recording as the labelled fallback.
- `nfst-f` uses a plain placeholder marksheet, not a rendered image of the injection text. Do not claim the injection image is live evidence.

## 5. Before you go on stage

- [ ] Verify says `ok`.
- [ ] Both AI buttons answered once during rehearsal (note provider, model and the time it took).
- [ ] Recording saved and labelled as the fallback.
- [ ] Atlas and the model need internet. Offline backup only if a local MongoDB and local files were prepared; otherwise the recording is the offline fallback.
- [ ] Screenshots of the key screens saved (needs the dashboards mounted).
