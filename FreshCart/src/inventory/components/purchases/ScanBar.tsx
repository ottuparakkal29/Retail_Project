import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CircleCheck, Plus, ScanBarcode } from 'lucide-react';

import { Product, ProductVariant } from '../../types/inventory';
import { formatRupees } from '../../utils/format';
import { CameraScanner } from '../CameraScanner';
import { ItemPicker } from '../ItemPicker';
import { GREEN, PLAIN } from '../team/styles';
import type { PurchaseDraft } from './draft';

interface ScanBarProps {
  products: Product[];
  variants: ProductVariant[];
  scannedBill: PurchaseDraft['scannedBill'];
  /** A bill is being read, or the purchase saved. */
  busy: boolean;
  cameraOpen: boolean;
  problem: string;
  /** What the last scan did. */
  message: string;
  onCamera: (open: boolean) => void;
  /** A barcode, or the QR code of a bill. False when it is a name instead. */
  onScan: (code: string) => boolean;
  onPick: (variant: ProductVariant) => void;
  /** Adds an item that the shop does not have, by its name. */
  onAddNew: (text: string) => void;
}

/** One box for everything that can be scanned, with a scanner, the camera or the keyboard. */
export const ScanBar: React.FC<ScanBarProps> = ({
  products,
  variants,
  scannedBill,
  busy,
  cameraOpen,
  problem,
  message,
  onCamera,
  onScan,
  onPick,
  onAddNew,
}) => {
  const [text, setText] = useState('');
  // What to look for by name; null while that is closed.
  const [search, setSearch] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Ready for a scanner. On a phone it would only open the keyboard.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches)
      inputRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (search !== null) searchRef.current?.focus();
  }, [search]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = text.trim();
    if (!code || busy) return;
    setText('');
    setSearch(onScan(code) ? null : code);
  };
  const closeSearch = () => {
    setSearch(null);
    inputRef.current?.focus();
  };

  return (
    <section
      aria-label="Scan items or a bill"
      className="rounded-lg border border-emerald-300 bg-[#F0FDF4] p-3.5"
    >
      <form onSubmit={submit} className="flex flex-wrap gap-2.5">
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">Barcode or bill code</span>
          <ScanBarcode
            className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#15803D]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            autoComplete="off"
            value={text}
            placeholder={busy ? 'Please wait…' : 'Scan a pack, carton or bill QR'}
            onChange={(e) => setText(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#15803D] bg-white pl-11 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-4 focus:ring-[#16A34A]/15"
          />
        </label>
        <button
          type="button"
          aria-pressed={cameraOpen}
          disabled={busy}
          onClick={() => onCamera(!cameraOpen)}
          className={GREEN}
        >
          {cameraOpen ? (
            <CameraOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Camera className="h-4 w-4" aria-hidden="true" />
          )}
          {cameraOpen ? 'Close Camera' : 'Camera Scan'}
        </button>
        <button
          type="button"
          aria-expanded={search !== null}
          disabled={busy}
          onClick={() => (search === null ? setSearch('') : closeSearch())}
          className={PLAIN}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Loose / Unbarcoded Item
        </button>
      </form>
      {search !== null && (
        <div className="animate-rise-in mt-3">
          <p className="mb-1.5 text-xs text-slate-700">
            Type its name. Choose your own item, or add it as a new one.
          </p>
          <ItemPicker
            // Starts again with another name.
            key={search}
            products={products}
            variants={variants}
            inBill={() => 0}
            inputRef={searchRef}
            initialText={search}
            onPick={(variant) => {
              onPick(variant);
              closeSearch();
            }}
            onEnterCode={(name) => {
              onAddNew(name);
              closeSearch();
            }}
            canAddNew
          />
        </div>
      )}
      {cameraOpen && (
        <div className="mt-3">
          <CameraScanner onScan={(code) => setSearch(onScan(code) ? null : code)} readsBills />
        </div>
      )}
      {problem ? (
        <p role="alert" className="mt-2.5 text-[13px] font-medium text-red-700">
          {problem}
        </p>
      ) : (
        <p role="status" className="mt-2.5 break-words text-[13px] text-slate-700">
          {message ? (
            <span className="font-medium text-[#15803D]">{message}</span>
          ) : scannedBill ? (
            <>
              <CircleCheck
                className="mr-1.5 inline h-4 w-4 align-[-3px] text-[#15803D]"
                aria-hidden="true"
              />
              <span className="font-semibold text-slate-900">
                Bill {scannedBill.number} from {scannedBill.seller} is filled in.
              </span>{' '}
              {scannedBill.itemCount} {scannedBill.itemCount === 1 ? 'item' : 'items'}, bill total{' '}
              {formatRupees(scannedBill.total)}. Check the items, then save.
            </>
          ) : (
            'The QR code of a FreshCart bill fills in the supplier, items, discounts and GST.'
          )}
        </p>
      )}
    </section>
  );
};
