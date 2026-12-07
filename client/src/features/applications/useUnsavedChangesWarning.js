import { useEffect } from 'react';

/**
 * Asks the browser to confirm before closing or reloading the tab while there
 * are unsaved edits. (In-app navigation shows the on-page banner instead: the
 * app uses <BrowserRouter>, which has no navigation blocker.)
 */
export function useUnsavedChangesWarning(dirty) {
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
