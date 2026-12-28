import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, LocateFixed } from 'lucide-react';

import { Place } from '@/lib/delivery';

import { createMap, createTiles, markerIcon } from './mapBase';

interface LiveMapProps {
  shop: Place | null;
  home: Place | null;
  person: Place | null;
  homeLabel: string;
  /** Shown over the bottom of the map. */
  children?: React.ReactNode;
}

const GREEN = '#16a34a';
const samePlace = (a: Place | null, b: Place | null) => a?.lat === b?.lat && a?.lng === b?.lng;

/** The shop, the customer's home and the delivery person, who moves smoothly between updates. */
export default function LiveMap({ shop, home, person, homeLabel, children }: LiveMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tilesRef = useRef<L.TileLayer | null>(null);
  const [showStreets, setShowStreets] = useState(true);

  useEffect(() => {
    const map = createMap(boxRef.current!);
    mapRef.current = map;
    tilesRef.current = createTiles();
    // The box can change size, for example when a phone is turned.
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(boxRef.current!);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current!;
    const tiles = tilesRef.current!;
    if (showStreets) tiles.addTo(map);
    else tiles.remove();
  }, [showStreets]);

  // Shows everything there is to see.
  const fit = () => {
    const places = [shop, home, person].filter((place) => place !== null);
    if (places.length === 0) return;
    // Leaves room for the buttons over the top and the bar over the bottom.
    mapRef.current?.fitBounds(L.latLngBounds(places), {
      paddingTopLeft: [56, 76],
      paddingBottomRight: [56, 126],
      maxZoom: 16,
    });
  };

  // Moving must not take the map away from someone looking around, so it only fits when a place
  // appears, goes, or is changed by hand.
  const fixedKey = JSON.stringify([shop, home, person !== null]);
  useEffect(() => {
    if (!shop && !home && !person) mapRef.current!.setView([10.5, 76.3], 8);
    else fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixedKey]);

  useEffect(() => {
    if (!shop) return;
    const marker = L.marker(shop, { icon: markerIcon('shop', 'Shop'), alt: 'Shop' });
    marker.addTo(mapRef.current!);
    return () => void marker.remove();
  }, [shop]);

  useEffect(() => {
    if (!home) return;
    const marker = L.marker(home, { icon: markerIcon('home', homeLabel), alt: homeLabel });
    marker.addTo(mapRef.current!);
    return () => void marker.remove();
  }, [home, homeLabel]);

  const personRef = useRef<{ marker: L.Marker; place: Place } | null>(null);
  useEffect(() => {
    if (!person) {
      personRef.current?.marker.remove();
      personRef.current = null;
    } else if (!personRef.current) {
      const icon = markerIcon('person', 'Deliveryman');
      const marker = L.marker(person, { icon, alt: 'Deliveryman', zIndexOffset: 1000 });
      personRef.current = { marker: marker.addTo(mapRef.current!), place: person };
    } else if (!samePlace(personRef.current.place, person)) {
      personRef.current.marker.setLatLng(person);
      personRef.current.place = person;
    }
  }, [person]);

  // A straight line, dashed because it is not the real road.
  const from = person ?? shop;
  useEffect(() => {
    if (!from || !home) return;
    const line = L.polyline([from, home], { color: GREEN, weight: 4, dashArray: '2 10' });
    line.addTo(mapRef.current!);
    return () => void line.remove();
  }, [from, home]);

  const tab = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
      active ? 'bg-[#15803D] text-white' : 'text-stone-600 hover:text-stone-900'
    }`;

  return (
    <div className="fc-map relative isolate overflow-hidden">
      <div ref={boxRef} aria-label="Map" className="h-[360px] sm:h-[400px]" />
      <div
        role="group"
        aria-label="Map style"
        className="absolute left-3 top-3 z-[500] flex rounded-lg border border-stone-200 bg-white p-0.5 shadow-sm"
      >
        <button
          type="button"
          aria-pressed={showStreets}
          onClick={() => setShowStreets(true)}
          className={tab(showStreets)}
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          OpenStreetMap
        </button>
        <button
          type="button"
          aria-pressed={!showStreets}
          onClick={() => setShowStreets(false)}
          className={tab(!showStreets)}
        >
          Route View
        </button>
      </div>
      <div className="absolute inset-x-3 bottom-6 z-[500] flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white/95 p-2 shadow-sm">
        <button
          type="button"
          onClick={fit}
          aria-label="Show everything on the map"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
        >
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
        </button>
        {children}
      </div>
    </div>
  );
}
