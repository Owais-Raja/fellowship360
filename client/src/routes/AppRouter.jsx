import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from '../components/Layout.jsx';
import { HomePage } from '../pages/HomePage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { AccountPage } from '../pages/AccountPage.jsx';
import { RequireAuth } from '../auth/RequireAuth.jsx';
import { SchemesApiProvider } from '../features/schemes/SchemesApiContext.jsx';
import { SchemesPage } from '../features/schemes/pages/SchemesPage.jsx';
import { SchemeDetailPage } from '../features/schemes/pages/SchemeDetailPage.jsx';
import { apiRequest } from '../api/client.js';

const requestSchemeData = async (path, options) => (await apiRequest(path, options)).data;

export function AppRouter() {
  return (
    <BrowserRouter>
      <SchemesApiProvider request={requestSchemeData}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/account" element={<AccountPage />} />
            <Route path="/schemes" element={<SchemesPage />} />
            <Route path="/schemes/:code" element={<SchemeDetailPage getStartApplicationHref={null} />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </SchemesApiProvider>
    </BrowserRouter>
  );
}
