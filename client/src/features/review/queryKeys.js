// Cache keys for the officer screens. Today and Cases share the case list, so both stay in step.
export const casesQueryKey = ['officer', 'cases'];
export const caseQueryKey = (id) => ['officer', 'case', id];
export const meritQueryKey = (cycleId) => ['officer', 'merit', cycleId];
