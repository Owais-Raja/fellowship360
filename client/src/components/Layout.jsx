import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';

export function Layout() {
  const { user, signOut } = useAuth();
  const isApplicant = user?.role === 'APPLICANT';
  const isOfficer = user && ['OFFICER', 'ADMIN'].includes(user.role);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to={isApplicant ? '/dashboard' : '/'} className="text-lg font-semibold text-slate-900">
            TribalScholar AI
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-slate-700">
            {!isApplicant ? (
              <Link to="/" className="hover:text-slate-950">
                Overview
              </Link>
            ) : null}
            {user ? (
              <>
                <Link to="/schemes" className="hover:text-slate-950">Schemes</Link>
                {user.role === 'APPLICANT' ? (
                  <>
                    <Link to="/dashboard" className="hover:text-slate-950">Dashboard</Link>
                    <Link to="/applications" className="hover:text-slate-950">My applications</Link>
                  </>
                ) : null}
                {isOfficer ? (
                  <>
                    <Link to="/officer/dashboard" className="hover:text-slate-950">Dashboard</Link>
                    <Link to="/officer/review" className="hover:text-slate-950">Officer review</Link>
                  </>
                ) : null}
                <Link to="/account" className="hover:text-slate-950">My account</Link>
                <button type="button" onClick={signOut}>Sign out</button>
              </>
            ) : (
              <Link to="/login" className="hover:text-slate-950">
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
