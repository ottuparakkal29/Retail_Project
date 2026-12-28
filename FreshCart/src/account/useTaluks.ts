import { useEffect, useState } from 'react';

import { errorMessage } from '@/inventory/api';

import { loadTaluks } from './accountApi';

/** The taluks of a district with their villages; null until they have loaded. */
export function useTaluks(district: string) {
  const [places, setPlaces] = useState<{ district: string; taluks: Map<string, string[]> } | null>(
    null
  );
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!district) return;
    let cancelled = false;
    loadTaluks(district).then(
      (taluks) => {
        if (cancelled) return;
        setPlaces({ district, taluks });
        setProblem('');
      },
      (error) => {
        if (!cancelled) setProblem(errorMessage(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [district, attempt]);
  return {
    taluks: places?.district === district ? places.taluks : null,
    problem,
    retry: () => setAttempt(attempt + 1),
  };
}
