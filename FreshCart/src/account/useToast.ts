import { useCallback, useEffect, useRef, useState } from 'react';

import { ToastMessage } from '@/storefront/components/ToastBanner';

const SHOW_MS = 3500;

/** One message at the bottom of the page, which goes away by itself. */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const dismiss = useCallback(() => setToast(null), []);
  const show = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    window.clearTimeout(timer.current);
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text, tone }));
    timer.current = window.setTimeout(() => setToast(null), SHOW_MS);
  }, []);
  return { toast, show, dismiss };
}
