import { useEffect, useRef } from 'react';
import L from 'leaflet';

import { createMap, createTiles } from '@/delivery/components/mapBase';
import { Place } from '@/lib/delivery';

export type PinLabel = 'Home' | 'Work' | 'Other';

interface ProfileMapProps {
  value: Place | null;
  /** Goes into the page as HTML, so it is never something a person typed. */
  label: PinLabel;
  onChange: (place: Place) => void;
}

const pinIcon = (label: PinLabel) =>
  L.divIcon({
    className: '',
    iconSize: [56, 60],
    iconAnchor: [28, 44],
    html: `<div style="display:flex;flex-direction:column;align-items:center;cursor:grab">
  <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center">
    <span style="position:absolute;bottom:2px;width:24px;height:10px;border-radius:9999px;background:rgba(21,128,61,.28)"></span>
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" style="position:relative;z-index:1;filter:drop-shadow(0 5px 10px rgba(21,128,61,.34))">
      <path d="M24 4C15.16 4 8 11.16 8 20C8 31.25 24 44 24 44C24 44 40 31.25 40 20C40 11.16 32.84 4 24 4Z" fill="#15803D" stroke="#fff" stroke-width="2.5"/>
      <circle cx="24" cy="19.5" r="7" fill="#F0FDF4"/>
      <path d="M20.5 20.5L24 17.2L27.5 20.5V23.2H20.5V20.5Z" fill="#15803D"/>
    </svg>
  </div>
  <span style="margin-top:-2px;padding:1px 7px;border-radius:9999px;background:rgba(255,255,255,.96);color:#14532D;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,.16)">${label}</span>
</div>`,
  });

/** The customer's own pin: tap the map or drag it. */
export default function ProfileMap({ value, label, onChange }: ProfileMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const map = createMap(boxRef.current!);
    createTiles().addTo(map);
    // Otherwise scrolling down the page zooms the map.
    map.scrollWheelZoom.disable();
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
    const map = mapRef.current!;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLatLng(value).setIcon(pinIcon(label));
    } else {
      const marker = L.marker(value, { icon: pinIcon(label), draggable: true, alt: 'Your pin' });
      marker.on('dragend', () => changeRef.current(marker.getLatLng()));
      markerRef.current = marker.addTo(map);
    }
    if (map.getZoom() < 15) map.setView(value, 16);
    else if (!map.getBounds().contains(value)) map.panTo(value);
  }, [value, label]);

  return (
    <div className="fc-map isolate h-full">
      <div ref={boxRef} aria-label="Choose your place on the map" className="h-full" />
    </div>
  );
}
