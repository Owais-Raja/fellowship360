import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';
export function AccountPage() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <section className="rounded-lg border border-slate-200 bg-white p-6">
    <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
    <dl className="mt-4 space-y-2"><dt className="text-sm text-slate-500">Email</dt><dd>{user.email}</dd><dt className="text-sm text-slate-500">Role</dt><dd>{user.role}</dd></dl>
    <p className="mt-6 text-sm text-slate-600">Your account is ready. Scholarship application and review workflows are still being built.</p>
  </section>;
}
