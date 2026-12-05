import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';

export function Layout() {
  const { user, signOut } = useAuth();
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <div className="bg-amber-100 border-b border-amber-300 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
        Demo configuration — official notification prevails. Synthetic records only.
      </div>
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/" className="text-lg font-semibold text-slate-900">
            TribalScholar AI
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-slate-700">
            <Link to="/" className="hover:text-slate-950">
              Overview
            </Link>
            {user ? <><Link to="/schemes">Schemes</Link><Link to="/account">My account</Link><button onClick={signOut}>Sign out</button></> : <Link to="/login" className="hover:text-slate-950">
              Sign in
            </Link>}
          </nav>
        </div>
      </header>
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
