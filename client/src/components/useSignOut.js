import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.js';
import { useNavigationGuard } from './unsavedChanges.js';

/** Returns a click handler that signs out, after asking about unsaved edits when there are any. */
export function useSignOut() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const guard = useNavigationGuard();
  return (event) => {
    const leave = () => {
      signOut();
      // Same render as the sign-out, so the sign-in page does not remember this user's page.
      navigate('/login', { replace: true });
    };
    if (guard(event, leave)) return;
    leave();
  };
}
