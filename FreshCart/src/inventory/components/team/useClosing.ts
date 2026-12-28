import { useCallback, useEffect, useState } from 'react';

const LEAVE_MS = 200;

/** Lets a dialog fade away before it is taken off the page. */
export function useClosing(onClose: () => void) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onClose, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onClose]);
  return { leaving, close: useCallback(() => setLeaving(true), []) };
}
