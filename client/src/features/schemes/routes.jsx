import { SchemesPage } from './pages/SchemesPage.jsx';
import { SchemeDetailPage } from './pages/SchemeDetailPage.jsx';

/**
 * Route objects for the lead's router (inside the signed-in layout):
 *   children: [...schemesRoutes, ...]
 */
export const schemesRoutes = [
  { path: 'schemes', element: <SchemesPage /> },
  { path: 'schemes/:code', element: <SchemeDetailPage /> },
];
