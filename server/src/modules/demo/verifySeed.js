// M6 D5 — checks a seeded database against expectedCounts.js. Read-only: it never writes.
//
// Use it after `npm run seed`, or after a rerun, to show the demo data is complete and unchanged:
//   const report = await verifySeed({ repository, ownerIdOf: (email) => userIdByEmail(email), countFiles });
//   report.ok === true, and report.checks lists every comparison with expected and actual.
import { expectedCounts } from './expectedCounts.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sortedTally = (items, keyOf) => Object.fromEntries(
  Object.entries(items.reduce((counts, item) => ({ ...counts, [keyOf(item)]: (counts[keyOf(item)] ?? 0) + 1 }), {})).sort(([a], [b]) => a.localeCompare(b))
);
const sorted = (counts) => Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));

/**
 * @param {object} deps
 * @param {object} deps.repository  Member 2's applications repository (read methods only)
 * @param {(email: string) => Promise<string|null>} deps.ownerIdOf  user id for a demo applicant email
 * @param {() => Promise<number>} [deps.countFiles]  number of stored files for the demo (omit if not countable)
 * @param {object} [deps.reviews]    review repository ({ findByApplicationId }); omit if merit inputs were not seeded
 * @param {Array} [deps.scenarios]
 */
export async function verifySeed({ repository, ownerIdOf, countFiles, reviews, scenarios }) {
  const expected = expectedCounts(scenarios);
  const checks = [];
  const check = (name, expectedValue, actualValue) => checks.push({ name, expected: expectedValue, actual: actualValue, ok: same(expectedValue, actualValue) });

  const found = [];
  for (const row of expected.scenarios) {
    const ownerId = await ownerIdOf(row.applicant);
    const application = ownerId
      ? await repository.findApplicationForOwner({ ownerId, schemeCode: row.schemeCode, cycleId: row.cycleId })
      : null;
    if (!application) {
      check(`${row.id}: application exists`, true, false);
      continue;
    }
    const documents = await repository.listDocuments(application.id);
    found.push({ row, application, documents });
    check(`${row.id}: status`, row.status, application.status);
    check(`${row.id}: documents`, row.documents, documents.length);
    check(`${row.id}: document versions`, row.versions, documents.reduce((sum, document) => sum + document.versions.length, 0));
    check(`${row.id}: deficiencies`, sorted(row.deficiencies), sortedTally(application.deficiencies, (d) => d.status));
    if (reviews) {
      const review = await reviews.findByApplicationId(application.id);
      check(`${row.id}: confirmed merit inputs`, row.confirmedInputs, review?.confirmedInputs?.length ?? 0);
    }
  }

  check('applications', expected.applications, found.length);
  check('applications by status', sorted(expected.byStatus), sortedTally(found, ({ application }) => application.status));
  check('applications by scheme', sorted(expected.byScheme), sortedTally(found, ({ application }) => application.schemeCode));
  check('documents', expected.documents, found.reduce((sum, item) => sum + item.documents.length, 0));
  if (countFiles) check('stored files', expected.files, await countFiles());

  return { ok: checks.every((item) => item.ok), checks, failures: checks.filter((item) => !item.ok), expected };
}
