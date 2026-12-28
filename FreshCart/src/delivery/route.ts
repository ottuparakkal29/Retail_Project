import { Place } from '@/lib/delivery';

/**
 * Roads come from the free OSRM service of FOSSGIS. Its rules: at most one request a second, light
 * use, and its name shown on the map (see LiveMap).
 */
const SERVICE = 'https://routing.openstreetmap.de/routed-car/route/v1/driving';
const GAP_MS = 1100;

export type Turn =
  | 'start'
  | 'straight'
  | 'left'
  | 'right'
  | 'slight left'
  | 'slight right'
  | 'uturn'
  | 'roundabout'
  | 'arrive';

export interface Step {
  turn: Turn;
  text: string;
  /** Metres from the start of the route, and seconds. */
  at: number;
  seconds: number;
}

export interface Route {
  points: Place[];
  /** Metres from the start, for each point. */
  along: number[];
  metres: number;
  seconds: number;
  steps: Step[];
}

/** Where someone is on a route. */
export interface Position {
  /** Metres from the start of the route, and metres beside it. */
  along: number;
  off: number;
  metresLeft: number;
  secondsLeft: number;
  /** The turn that comes next, and the metres until it. */
  next: Step;
  metresToNext: number;
  /** The part that is still ahead. */
  line: Place[];
}

interface OsrmStep {
  distance: number;
  duration: number;
  name: string;
  ref?: string;
  maneuver: { type: string; modifier?: string; exit?: number };
}

const RAD = Math.PI / 180;
const EARTH = 6371000;

/** Metres east and north of a point; exact enough within a town. */
const flat = (from: Place, to: Place) => ({
  x: (to.lng - from.lng) * RAD * EARTH * Math.cos(from.lat * RAD),
  y: (to.lat - from.lat) * RAD * EARTH,
});
const metresBetween = (a: Place, b: Place) => {
  const { x, y } = flat(a, b);
  return Math.hypot(x, y);
};

function turnOf({ type, modifier = '' }: OsrmStep['maneuver']): Turn {
  if (type === 'depart') return 'start';
  if (type === 'arrive') return 'arrive';
  if (/^(roundabout|rotary)$/.test(type)) return 'roundabout';
  if (modifier === 'uturn') return 'uturn';
  if (modifier.startsWith('slight')) return modifier as Turn;
  if (modifier.endsWith('left')) return 'left';
  if (modifier.endsWith('right')) return 'right';
  return 'straight';
}

function describe(step: OsrmStep, turn: Turn, target: string): string {
  const road = step.name || step.ref;
  const onto = road ? ` onto ${road}` : '';
  switch (turn) {
    case 'start':
      return road ? `Start on ${road}` : 'Start';
    case 'arrive':
      return `Arrive at ${target}`;
    case 'roundabout':
      return `At the roundabout, take exit ${step.maneuver.exit ?? 1}${onto}`;
    case 'uturn':
      return `Make a U-turn${onto}`;
    case 'straight':
      return `Go straight${onto}`;
    case 'slight left':
    case 'slight right':
      return `Keep ${turn.slice(7)}${onto}`;
    default:
      return `Turn ${turn}${onto}`;
  }
}

export function readRoute(data: unknown, target: string): Route {
  const { routes } = data as {
    routes: {
      distance: number;
      duration: number;
      geometry: { coordinates: [number, number][] };
      legs: { steps: OsrmStep[] }[];
    }[];
  };
  const found = routes[0];
  const points = found.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    along.push(along[i - 1] + metresBetween(points[i - 1], points[i]));
  }
  // The service measures a little differently; the steps must fit the points.
  const metres = along[along.length - 1];
  const scale = found.distance > 0 ? metres / found.distance : 1;

  const steps: Step[] = [];
  let at = 0;
  let seconds = 0;
  for (const step of found.legs[0].steps) {
    const turn = turnOf(step.maneuver);
    // A road that only changes its name, or the way out of a roundabout, is nothing to do.
    const nothingToDo =
      /^exit (roundabout|rotary)$/.test(step.maneuver.type) ||
      (turn === 'straight' && step.maneuver.type !== 'end of road');
    if (!nothingToDo) steps.push({ turn, text: describe(step, turn, target), at, seconds });
    at += step.distance * scale;
    seconds += step.duration;
  }
  return { points, along, metres, seconds: found.duration, steps };
}

export function locate(route: Route, place: Place): Position {
  const { points, along } = route;
  let best = { off: metresBetween(points[0], place), at: 0, index: 0, point: points[0] };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const line = flat(a, b);
    const me = flat(a, place);
    const length = line.x ** 2 + line.y ** 2;
    const part = length ? Math.min(1, Math.max(0, (me.x * line.x + me.y * line.y) / length)) : 0;
    const off = Math.hypot(me.x - part * line.x, me.y - part * line.y);
    if (off < best.off) {
      best = {
        off,
        at: along[i - 1] + part * (along[i] - along[i - 1]),
        index: i - 1,
        point: { lat: a.lat + part * (b.lat - a.lat), lng: a.lng + part * (b.lng - a.lng) },
      };
    }
  }

  const { steps } = route;
  const last = steps[steps.length - 1];
  const next = steps.find((step) => step.at > best.at + 8) ?? last;
  const before = [...steps].reverse().find((step) => step.at <= best.at) ?? steps[0];
  const span = next.at - before.at;
  const part = span > 0 ? Math.min(1, (best.at - before.at) / span) : 1;
  const passed = before.seconds + part * (next.seconds - before.seconds);

  return {
    along: best.at,
    off: best.off,
    metresLeft: Math.max(0, route.metres - best.at),
    secondsLeft: Math.max(0, route.seconds - passed),
    next,
    metresToNext: Math.max(0, next.at - best.at),
    line: [best.point, ...points.slice(best.index + 1)],
  };
}

const saved = new Map<string, Promise<unknown>>();
let nextAt = 0;

/** Loads the way by road. The same way is asked for only once. */
export async function loadRoute(from: Place, to: Place, target: string): Promise<Route> {
  // Four decimals are about 10 metres.
  const text = (place: Place) => `${place.lng.toFixed(4)},${place.lat.toFixed(4)}`;
  const key = `${text(from)};${to.lng},${to.lat}`;
  let loading = saved.get(key);
  if (!loading) {
    loading = (async () => {
      const now = Date.now();
      const wait = Math.max(0, nextAt - now);
      nextAt = now + wait + GAP_MS;
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      const response = await fetch(
        `${SERVICE}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`,
        { signal: AbortSignal.timeout(15000) }
      );
      if (!response.ok) throw new Error(`Route service answered ${response.status}`);
      return response.json();
    })();
    saved.set(key, loading);
    loading.catch(() => saved.delete(key));
  }
  return readRoute(await loading, target);
}

export function formatMinutes(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
}
