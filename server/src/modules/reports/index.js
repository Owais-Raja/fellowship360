// Public entry point of the reports/dashboard module (M6).
export { createDashboardRouter } from './dashboard.routes.js';
export { buildApplicantDashboard, buildOfficerDashboard, dashboardRecordSchema } from './dashboard.service.js';
export { applicantDashboardSchema, officerDashboardSchema, OFFICER_DASHBOARD_STATUSES } from './dashboard.contracts.js';
export { createScenarioSource } from './sources/scenarioSource.js';
export { createApplicationsDashboardSource } from './sources/applicationsSource.js';
