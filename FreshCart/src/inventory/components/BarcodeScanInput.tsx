import React, { useState } from 'react';
import { Camera, ScanBarcode } from 'lucide-react';

import { CameraScanner } from './CameraScanner';

export type ScanMethod = 'camera' | 'reader';

const SCAN_METHODS = [
  { id: 'camera', label: 'Phone scanner', hint: 'Scan with a camera', Icon: Camera },
  { id: 'reader', label: 'Barcode pointer', hint: 'USB or Bluetooth scanner', Icon: ScanBarcode },
] as const;

interface BarcodeScanInputProps {
  /** Return 'stop' to close the camera; otherwise it stays on for the next item. */
  onScan: (barcode: string) => 'stop' | void;
  onMethodChange?: (method: ScanMethod) => void;
  defaultMethod?: ScanMethod | null;
  /** Shown for the phone scanner instead of this device's own camera. */
  cameraPanel?: React.ReactNode;
  /** Turns the camera off for now, for example while a quantity is typed. */
  cameraPaused?: boolean;
  /** Lets the parent put the cursor back in the barcode box. */
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

// The two ways to scan: a camera, or a reader that types the code and presses Enter.
export const BarcodeScanInput: React.FC<BarcodeScanInputProps> = ({
  onScan,
  onMethodChange,
  defaultMethod = null,
  cameraPanel,
  cameraPaused = false,
  inputRef,
}) => {
  const [method, setMethod] = useState<ScanMethod | null>(defaultMethod);
  const [code, setCode] = useState('');

  return (
    <>
      <div className="mt-4 grid max-w-xl grid-cols-2 gap-3" role="group" aria-label="How to scan">
        {SCAN_METHODS.map(({ id, label, hint, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={method === id}
            onClick={() => {
              setMethod(id);
              onMethodChange?.(id);
            }}
            className={`flex items-center gap-3 rounded-md border px-4 py-3 text-left transition-colors ${
              method === id
                ? 'border-emerald-600 bg-[#F0FDF4] text-emerald-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </span>
          </button>
        ))}
      </div>

      {method === 'camera' && cameraPanel}

      {method === 'camera' && !cameraPanel && !cameraPaused && (
        <CameraScanner
          onScan={(barcode) => {
            if (onScan(barcode) === 'stop') setMethod(null);
          }}
        />
      )}

      {method === 'reader' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const barcode = code.trim();
            setCode('');
            if (barcode) onScan(barcode);
          }}
          className="mt-4 flex max-w-xl gap-3"
        >
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              autoFocus
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Scan or type a barcode"
              aria-label="Barcode"
              className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-9 pr-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>
          <button
            type="submit"
            className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Find
          </button>
        </form>
      )}
    </>
  );
};
