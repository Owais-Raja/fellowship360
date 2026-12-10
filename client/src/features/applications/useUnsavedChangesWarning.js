import { useEffect } from 'react';
import { useRegisterUnsavedChanges } from '../../components/unsavedChanges.js';

/**
 * While there are unsaved edits:
 * - the browser asks before closing or reloading the tab (beforeunload), and
 * - links in the app shell (header, account menu, sign out) ask before leaving.
 * The browser's own Back button inside the app is not intercepted (the app uses
 * <BrowserRouter>, which has no navigation blocker); the on-page banner still shows.
 */
export function useUnsavedChangesWarning(dirty) {
  useRegisterUnsavedChanges(dirty);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}
