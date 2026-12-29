import { useCallback, useEffect, useRef, useState } from 'react';

const LEAVE_MS = 220;

/** For a page that slides over the shop. The browser's or phone's Back button and Escape close
 * it; `historyKey` marks its entry in the browser history. `onClose` runs when it has gone. */
export function useSlidingPage(historyKey: string, onClose: () => void) {
  const [leaving, setLeaving] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!window.history.state?.[historyKey])
      window.history.pushState({ ...window.history.state, [historyKey]: true }, '');
    const leave = () => setLeaving(true);
    window.addEventListener('popstate', leave);
    return () => window.removeEventListener('popstate', leave);
  }, [historyKey]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onClose, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onClose]);

  const goBack = useCallback(() => {
    setLeaving(true);
    if (window.history.state?.[historyKey]) window.history.back();
  }, [historyKey]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') goBack();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [goBack]);

  // The shop behind must not scroll along.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    backRef.current?.focus();
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return {
    goBack,
    backRef,
    pageClass: `fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-contain bg-[#FAFAF9] ${
      leaving ? 'animate-page-leave pointer-events-none' : 'animate-page-enter'
    }`,
  };
}
