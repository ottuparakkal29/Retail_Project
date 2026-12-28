import { useEffect, useMemo, useRef, useState } from 'react';

import { Place } from '@/lib/delivery';

import { loadRoute, locate, Position, Route } from './route';

/** Farther than this beside the road, a new way is looked for. */
const OFF_ROUTE_M = 70;
const CHECK_MS = 3000;
const AGAIN_MS = 15000;

interface RouteResult {
  route: Route | null;
  position: Position | null;
  /** The road could not be loaded. It is tried again by itself. */
  failed: boolean;
}

/** The way by road between two places. It follows `from`, and changes when they take another road. */
export function useRoute(from: Place | null, to: Place | null, target: string): RouteResult {
  const [found, setFound] = useState<{ route: Route; to: Place } | null>(null);
  const [failedTo, setFailedTo] = useState<Place | null>(null);
  const latest = useRef({ from, found });

  useEffect(() => {
    latest.current = { from, found };
  }, [from, found]);

  const ready = from !== null;
  useEffect(() => {
    if (!ready || !to) return;
    let stopped = false;
    let loading = false;
    let askedAt = -Infinity;

    const check = async () => {
      const { from: start, found: current } = latest.current;
      if (!start || loading || document.visibilityState !== 'visible') return;
      if (current?.to === to && locate(current.route, start).off <= OFF_ROUTE_M) return;
      if (Date.now() - askedAt < AGAIN_MS) return;
      loading = true;
      askedAt = Date.now();
      try {
        const route = await loadRoute(start, to, target);
        if (!stopped) {
          setFound({ route, to });
          setFailedTo(null);
        }
      } catch {
        if (!stopped) setFailedTo(to);
      }
      loading = false;
    };

    void check();
    const timer = window.setInterval(() => void check(), CHECK_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [ready, to, target]);

  const route = to && found?.to === to ? found.route : null;
  const position = useMemo(() => (route && from ? locate(route, from) : null), [route, from]);
  return { route, position, failed: !route && to !== null && failedTo === to };
}
