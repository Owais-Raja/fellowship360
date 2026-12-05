# Member 4 review handoff (R1–R3 core)

This branch starts from `dev`, which currently contains only the initial README. The proposed scaffold and OpenAPI file are on another feature branch and are not yet approved or merged. This module therefore provides pure review operations and synthetic API examples without registering routes or creating a second application status store.

`review.mjs` prepares version-checked review actions for an authorized officer/admin. The integration layer must persist each action and its audit event together, and call Member 2's application transition service for `start-review` and correction requests. Reads must use `officerReviewSnapshot` without writes. Route handlers must authenticate and authorize before loading cases or files; these pure functions provide a second guard, not complete HTTP access control.

The `validateAnalysis` callback must verify AI provenance against the current officer analysis, case, audience and source fingerprint. Without that callback, AI-assisted deficiency submission fails closed. A manual deficiency does not need AI provenance. Applicant correction responses should use `applicantDeficiencies`, which leaves out internal review details.

`decisions.mjs` provides the scrutiny approval gate and merit preview. The eligibility callback must invoke Member 1's deterministic evaluator on current confirmed values. The merit preview reads the published scheme's `sortKeys`, checks current verified source versions, ranks exact ties by competition rank, and gives explicit exclusion reasons. Persistence and the endpoint wrapper remain integration work.

The synthetic examples in `fixtures/api-examples.json` follow the proposed OpenAPI request shapes. The shared contract still needs approval of exact response fields, IDs, the transition interface, the document handle, audit persistence, and AI snapshot lookup. R3 endpoints and R4 UI require those dependencies and are not represented as complete here.
