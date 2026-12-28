import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import './map.css';

const ICONS = {
  shop: '<path d="M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6M3 9h18"/>',
  home: '<path d="M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
  person: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8zM3.3 8.2L12 13l8.7-4.8M12 13v8M7.5 5.5l9 5"/>',
};

/** The label is put in as HTML, so it must be fixed text and never something a person typed. */
export function markerIcon(kind: keyof typeof ICONS, label: string) {
  return L.divIcon({
    className: kind === 'person' ? 'fc-moving' : '',
    iconSize: [96, 60],
    iconAnchor: [48, 20],
    html: `<div class="fc-marker fc-${kind}"><span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[kind]}</svg></span><b>${label}</b></div>`,
  });
}

export const createTiles = () =>
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });

export function createMap(element: HTMLElement) {
  const map = L.map(element, { zoomControl: false });
  L.control.zoom({ position: 'topright' }).addTo(map);
  map.on('zoomstart', () => element.classList.add('fc-zooming'));
  map.on('zoomend', () => window.setTimeout(() => element.classList.remove('fc-zooming'), 50));
  return map;
}
