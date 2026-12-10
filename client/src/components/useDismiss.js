import { useEffect } from 'react';

/**
 * Closes a disclosure (menu, panel) on Escape or on a click outside `containerRef`.
 * Escape returns focus to `triggerRef`, so keyboard users are not lost.
 */
export function useDismiss({ open, onClose, containerRef, triggerRef }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      onClose();
      triggerRef?.current?.focus();
    };
    const onPointer = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open, onClose, containerRef, triggerRef]);
}
