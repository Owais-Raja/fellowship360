import { useEffect, useState } from 'react';

const QUERY = '(max-width: 639px)';
const read = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY).matches : false);

/** True on phone-sized screens, where the tour card becomes a bottom sheet. */
export function useIsCompact() {
  const [compact, setCompact] = useState(read);
  useEffect(() => {
    const list = window.matchMedia?.(QUERY);
    if (!list) return undefined;
    const onChange = () => setCompact(list.matches);
    list.addEventListener?.('change', onChange);
    onChange();
    return () => list.removeEventListener?.('change', onChange);
  }, []);
  return compact;
}
