import { useCallback, useMemo, useRef, useState } from 'react';
import { Button } from './ui/Button.jsx';
import { Dialog } from './ui/Dialog.jsx';
import { UnsavedChangesContext } from './unsavedChanges.js';

export function UnsavedChangesProvider({ children }) {
  const sources = useRef(new Set());
  const [pending, setPending] = useState(null);

  const register = useCallback((id) => {
    sources.current.add(id);
    return () => sources.current.delete(id);
  }, []);

  const guard = useCallback((event, proceed) => {
    if (sources.current.size === 0) return false;
    event?.preventDefault?.();
    setPending(() => proceed);
    return true;
  }, []);

  const value = useMemo(() => ({ register, guard }), [register, guard]);

  const leave = () => {
    const proceed = pending;
    setPending(null);
    sources.current.clear();
    proceed?.();
  };

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        title="Leave without saving?"
        description="You have changes that are not saved yet. If you leave this page now, they will be lost."
        actions={(
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>Stay on this page</Button>
            <Button variant="danger" onClick={leave}>Leave without saving</Button>
          </>
        )}
      />
    </UnsavedChangesContext.Provider>
  );
}
