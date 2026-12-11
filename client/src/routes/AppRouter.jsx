import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from '../components/Layout.jsx';
import { HomePage } from '../pages/HomePage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { AccountPage } from '../pages/AccountPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { useAuth } from '../auth/AuthContext.js';
import { RequireAuth } from '../auth/RequireAuth.jsx';
import { homePathFor } from '../auth/roles.js';
import { SchemesApiProvider } from '../features/schemes/SchemesApiContext.jsx';
import { SchemesPage } from '../features/schemes/pages/SchemesPage.jsx';
import { SchemeDetailPage } from '../features/schemes/pages/SchemeDetailPage.jsx';
import { ApplicationPage, MyApplicationsPage, NewApplicationPage } from '../features/applications';
import { AiAnalysisPanel } from '../features/ai';
import { ApplicantDashboard, createDashboardApi, OfficerDashboard } from '../features/dashboard';
import { EvidencePanel } from '../features/ocr';
import { CasePage, CasesPage, createOfficerReviewApi, MeritPage } from '../features/review';
import { AdminPage, createAdminApi } from '../features/admin';
import { apiRequest } from '../api/client.js';

const requestSchemeData = async (path, options) => (await apiRequest(path, options)).data;
const officerReviewApi = createOfficerReviewApi(apiRequest);
const dashboardApi = createDashboardApi(apiRequest);
const adminApi = createAdminApi(apiRequest);

// Old addresses keep working: the review queue is now the Cases list, with its filters carried over.
function RedirectKeepingSearch({ to }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

// Visitors see the landing page; signed-in users start on their role's home.
function HomeIndex() {
  const { user } = useAuth();
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return <HomePage />;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <SchemesApiProvider request={requestSchemeData}>
        <Routes>
          {/* The landing page has its own header and footer, so it sits outside the app shell. */}
          <Route path="/" element={<HomeIndex />} />
          <Route element={<Layout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route path="/account" element={<AccountPage />} />
              <Route path="/schemes" element={<SchemesPage />} />
              <Route path="/schemes/:code" element={<SchemeDetailPage />} />
            </Route>
            <Route element={<RequireAuth roles={['APPLICANT']} />}>
              <Route path="/dashboard" element={<ApplicantDashboard api={dashboardApi} />} />
              <Route path="/applications" element={<MyApplicationsPage />} />
              <Route path="/applications/new" element={<NewApplicationPage />} />
              <Route path="/applications/:id" element={<ApplicationPage />} />
            </Route>
            <Route element={<RequireAuth roles={['OFFICER', 'ADMIN']} />}>
              <Route path="/officer" element={<Navigate to="/officer/dashboard" replace />} />
              <Route path="/officer/dashboard" element={<OfficerDashboard api={dashboardApi} reviewApi={officerReviewApi} />} />
              <Route path="/officer/cases" element={<CasesPage api={officerReviewApi} />} />
              <Route
                path="/officer/cases/:id"
                element={<CasePage api={officerReviewApi} EvidencePanel={EvidencePanel} AiAnalysisPanel={AiAnalysisPanel} />}
              />
              <Route path="/officer/merit" element={<MeritPage api={officerReviewApi} />} />
              <Route path="/officer/review" element={<RedirectKeepingSearch to="/officer/cases" />} />
            </Route>
            <Route element={<RequireAuth roles={['ADMIN']} />}>
              <Route path="/admin" element={<AdminPage api={adminApi} />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </SchemesApiProvider>
    </BrowserRouter>
  );
}
