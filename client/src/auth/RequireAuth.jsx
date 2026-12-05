import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext.js';

export function RequireAuth({ roles }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <p role="alert">You do not have access to this page.</p>;
  return <Outlet />;
}
