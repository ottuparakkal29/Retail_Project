import { useEffect, useState } from 'react';

import {
  distanceKm,
  locationProblem,
  Place,
  shareDeliveryLocation,
  stopDeliveryLocation,
} from '@/lib/delivery';

/** Sends at most this often while moving, and this often while standing still. */
const MOVING_MS = 5000;
const STILL_MS = 20000;
const MOVED_KM = 0.01;

/**
 * Shares this phone's place with the customers for as long as it is on. staffIds are the teams the
 * person is carrying orders for, joined with commas.
 */
export function useShareLocation(staffIds: string, on: boolean) {
  const [place, setPlace] = useState<Place | null>(null);
  const [problem, setProblem] = useState('');
  const active = on && staffIds !== '';

  useEffect(() => {
    if (!active) return;
    const ids = staffIds.split(',');
    if (!navigator.geolocation) {
      const timer = window.setTimeout(() => setProblem(locationProblem(null)), 0);
      return () => window.clearTimeout(timer);
    }
    let latest: { place: Place; accuracy: number } | null = null;
    let sent: { place: Place; at: number } | null = null;
    let sending = false;
    let stopped = false;

    const send = async () => {
      if (!latest || sending || stopped) return;
      const waited = sent ? Date.now() - sent.at : Infinity;
      const moved = !sent || distanceKm(sent.place, latest.place) >= MOVED_KM;
      if (waited < (moved ? MOVING_MS : STILL_MS)) return;
      sending = true;
      const { place: current, accuracy } = latest;
      try {
        await Promise.all(ids.map((id) => shareDeliveryLocation(id, current, accuracy)));
        sent = { place: current, at: Date.now() };
      } catch {
        // No signal: the timer tries again.
      }
      sending = false;
      // Turned off while the last one was on its way.
      if (stopped) ids.forEach((id) => void stopDeliveryLocation(id).catch(() => {}));
    };

    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        latest = {
          place: { lat: coords.latitude, lng: coords.longitude },
          accuracy: coords.accuracy,
        };
        setPlace(latest.place);
        setProblem('');
        void send();
      },
      (error) => setProblem(locationProblem(error)),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
    );
    const timer = window.setInterval(() => void send(), 2500);

    // A phone stops giving its place when the screen goes dark, so it is kept on.
    let lock: WakeLockSentinel | null = null;
    const keepAwake = async () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // Low battery, for example. Sharing still works while the screen is on.
      }
    };
    void keepAwake();
    document.addEventListener('visibilitychange', keepAwake);

    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', keepAwake);
      void lock?.release().catch(() => {});
      ids.forEach((id) => void stopDeliveryLocation(id).catch(() => {}));
      setPlace(null);
      setProblem('');
    };
  }, [active, staffIds]);

  return { active, place, problem };
}
