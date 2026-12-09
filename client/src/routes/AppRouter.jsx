import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from '../components/Layout.jsx';
import { HomePage } from '../pages/HomePage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { AccountPage } from '../pages/AccountPage.jsx';
import { useAuth } from '../auth/AuthContext.js';
import { RequireAuth } from '../auth/RequireAuth.jsx';
import { SchemesApiProvider } from '../features/schemes/SchemesApiContext.jsx';
import { SchemesPage } from '../features/schemes/pages/SchemesPage.jsx';
import { SchemeDetailPage } from '../features/schemes/pages/SchemeDetailPage.jsx';
import { ApplicationPage, MyApplicationsPage, NewApplicationPage } from '../features/applications';
import { AiAnalysisPanel } from '../features/ai';
import { ApplicantDashboard, createDashboardApi, OfficerDashboard } from '../features/dashboard';
import { EvidencePanel } from '../features/ocr';
import { createOfficerReviewApi, OfficerReviewApp } from '../features/review';
import { apiRequest } from '../api/client.js';

const requestSchemeData = async (path, options) => (await apiRequest(path, options)).data;
const officerReviewApi = createOfficerReviewApi(apiRequest);
const dashboardApi = createDashboardApi(apiRequest);

function HomeIndex() {
  const { user } = useAuth();
  if (user?.role === 'APPLICANT') return <Navigate to="/dashboard" replace />;
  return <HomePage />;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <SchemesApiProvider request={requestSchemeData}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomeIndex />} />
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
              <Route path="/officer" element={<Navigate to="/officer/review" replace />} />
              <Route path="/officer/dashboard" element={<OfficerDashboard api={dashboardApi} />} />
              <Route
                path="/officer/review"
                element={(
                  <OfficerReviewApp
                    api={officerReviewApi}
                    EvidencePanel={EvidencePanel}
                    AiAnalysisPanel={AiAnalysisPanel}
                  />
                )}
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </SchemesApiProvider>
    </BrowserRouter>
  );
}
