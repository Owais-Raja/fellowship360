import { createContext, useContext, useEffect, useId } from 'react';

/**
 * In-app guard for unsaved edits. A screen with unsaved edits registers itself;
 * shell links (header, account menu, sign out) ask before leaving.
 * The browser's own beforeunload prompt still covers closing or reloading the tab.
 * Without a provider (for example in isolated page tests) nothing is guarded.
 */
export const UnsavedChangesContext = createContext(null);

/** Registers this screen as having unsaved edits while `dirty` is true. */
export function useRegisterUnsavedChanges(dirty) {
  const register = useContext(UnsavedChangesContext)?.register;
  const id = useId();
  useEffect(() => {
    if (!dirty || !register) return undefined;
    return register(id);
  }, [dirty, register, id]);
}

/**
 * Returns guard(event, proceed): when edits are unsaved it cancels the event, asks
 * the user, and runs `proceed` only if they choose to leave. Returns true when it
 * intercepted the event, so the caller should stop.
 */
export function useNavigationGuard() {
  return useContext(UnsavedChangesContext)?.guard ?? (() => false);
}
