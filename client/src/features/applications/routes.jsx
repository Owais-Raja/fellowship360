import { ApplicationPage } from './pages/ApplicationPage.jsx';
import { MyApplicationsPage } from './pages/MyApplicationsPage.jsx';
import { NewApplicationPage } from './pages/NewApplicationPage.jsx';

/**
 * Route objects for the lead's router, inside <RequireAuth roles={['APPLICANT']} />.
 * /applications/new matches M2's defaultStartApplicationHref(cycle).
 */
export const applicationsRoutes = [
  { path: 'applications', element: <MyApplicationsPage /> },
  { path: 'applications/new', element: <NewApplicationPage /> },
  { path: 'applications/:id', element: <ApplicationPage /> }
];
