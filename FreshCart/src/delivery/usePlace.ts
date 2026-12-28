import { useMemo } from 'react';

import { Place, toPlace } from '@/lib/delivery';

/** The same object for as long as the place is the same, so that the map only redraws changes. */
export const usePlace = (lat?: number | null, lng?: number | null): Place | null =>
  useMemo(() => toPlace(lat, lng), [lat, lng]);
