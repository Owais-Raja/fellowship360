import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Previews of files, one per key: an uploaded document fetched from the server, or a file just chosen
 * on this device before it is uploaded. Every object URL made here is revoked when its preview is
 * hidden, replaced or the screen is left.
 *
 * toggle(key, load, mediaType): `load` returns a Blob (or File). Calling it again for the same key hides the preview.
 */
export function useFilePreview() {
  const [previews, setPreviews] = useState({});
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});
  const urls = useRef({});
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const held = urls.current;
    return () => {
      mounted.current = false;
      for (const url of Object.values(held)) URL.revokeObjectURL?.(url);
    };
  }, []);

  const hide = useCallback((key) => {
    if (urls.current[key]) {
      URL.revokeObjectURL?.(urls.current[key]);
      delete urls.current[key];
    }
    setPreviews((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setErrors((current) => (current[key] ? { ...current, [key]: '' } : current));
  }, []);

  const toggle = useCallback(async (key, load, mediaType = '') => {
    if (urls.current[key]) { hide(key); return; }
    setLoading((current) => ({ ...current, [key]: true }));
    setErrors((current) => ({ ...current, [key]: '' }));
    try {
      const blob = await load();
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      urls.current[key] = url;
      setPreviews((current) => ({ ...current, [key]: { url, mediaType: blob.type || mediaType } }));
    } catch (failure) {
      if (mounted.current) setErrors((current) => ({ ...current, [key]: failure?.message || 'The file could not be opened.' }));
    } finally {
      if (mounted.current) setLoading((current) => ({ ...current, [key]: false }));
    }
  }, [hide]);

  return { previews, loading, errors, toggle, hide };
}
