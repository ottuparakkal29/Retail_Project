import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed } from 'lucide-react';

import { locationProblem, Place } from '@/lib/delivery';

import { createMap, createTiles, markerIcon } from './mapBase';

interface PinPickerProps {
  value: Place | null;
  onChange: (place: Place) => void;
  kind: 'home' | 'shop';
}

/** Chooses a place: with the device's location, by tapping the map, or by dragging the pin. */
export default function PinPicker({ value, onChange, kind }: PinPickerProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const changeRef = useRef(onChange);
  const [finding, setFinding] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    changeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const map = createMap(boxRef.current!);
    createTiles().addTo(map);
    map.setView([10.5, 76.3], 8);
    map.on('click', (event) => changeRef.current(event.latlng));
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(boxRef.current!);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!value) return;
    const map = mapRef.current!;
    if (markerRef.current) {
      markerRef.current.setLatLng(value);
    } else {
      const label = kind === 'shop' ? 'Shop' : 'Home';
      const marker = L.marker(value, {
        icon: markerIcon(kind, label),
        draggable: true,
        alt: label,
      });
      marker.on('dragend', () => changeRef.current(marker.getLatLng()));
      markerRef.current = marker.addTo(map);
    }
    if (map.getZoom() < 15) map.setView(value, 17);
    else if (!map.getBounds().contains(value)) map.panTo(value);
  }, [value, kind]);

  const findMe = () => {
    setProblem('');
    if (!navigator.geolocation) return setProblem(locationProblem(null));
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFinding(false);
        onChange({ lat: coords.latitude, lng: coords.longitude });
      },
      (error) => {
        setFinding(false);
        setProblem(locationProblem(error));
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={findMe}
        disabled={finding}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#15803D] bg-[#F0FDF4] px-4 py-2.5 text-sm font-semibold text-[#14532D] hover:bg-[#DCFCE7] disabled:opacity-60 sm:w-auto"
      >
        <LocateFixed className="h-4 w-4" aria-hidden="true" />
        {finding ? 'Finding you…' : 'Use my location'}
      </button>
      {problem && (
        <p role="alert" className="text-xs font-semibold text-red-700">
          {problem}
        </p>
      )}
      <div className="fc-map isolate overflow-hidden rounded-xl border border-stone-200">
        <div ref={boxRef} aria-label="Choose the place on the map" className="h-60" />
      </div>
      <p className="text-xs text-stone-600">
        {value ? 'Wrong place? Drag the pin or tap the map.' : 'Or zoom in and tap the place.'}
      </p>
    </div>
  );
}
