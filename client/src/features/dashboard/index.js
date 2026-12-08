// Public entry point of the dashboard screens (M6). The lead mounts them in AppRouter.
export { ApplicantDashboard } from './ApplicantDashboard.jsx';
export { OfficerDashboard } from './OfficerDashboard.jsx';
export { createDashboardApi } from './api.js';
export { OFFICER_QUEUE_PATH, queueHref } from './queueLink.js';
