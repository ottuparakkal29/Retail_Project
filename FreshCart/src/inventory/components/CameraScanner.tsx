import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

interface CameraScannerProps {
  /** Called once each time a barcode comes into view. */
  onScan: (barcode: string) => void;
}

// A barcode counts again only after it has been out of view this long, so holding an item in
// front of the camera does not add it over and over.
const REPEAT_GAP_MS = 2000;

const HINTS = new Map<DecodeHintType, unknown>([
  [
    DecodeHintType.POSSIBLE_FORMATS,
    [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128],
  ],
  [DecodeHintType.TRY_HARDER, true],
]);

function cameraProblem(error: unknown): string {
  switch ((error as { name?: string } | null)?.name) {
    case 'NotAllowedError':
      return 'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
      return 'The camera is being used by another app. Close it and try again.';
    default:
      return 'The camera could not be started. Use the barcode pointer option instead.';
  }
}

export const CameraScanner: React.FC<CameraScannerProps> = ({ onScan }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [problem, setProblem] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    // Browsers only offer the camera on https pages (and localhost).
    if (!navigator.mediaDevices?.getUserMedia) {
      setProblem('The camera only works on a secure (https) page. Open the live website instead.');
      return;
    }
    let done = false;
    let lastCode = '';
    let lastSeen = 0;
    const reader = new BrowserMultiFormatReader(HINTS, { delayBetweenScanAttempts: 120 });
    const starting = reader.decodeFromConstraints(
      {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      },
      videoRef.current!,
      (result) => {
        if (!result || done) return;
        const code = result.getText();
        const now = Date.now();
        const isNew = code !== lastCode || now - lastSeen > REPEAT_GAP_MS;
        lastCode = code;
        lastSeen = now;
        if (isNew) onScanRef.current(code);
      }
    );
    starting.then(
      () => {
        if (!done) setReady(true);
      },
      (error) => {
        if (!done) setProblem(cameraProblem(error));
      }
    );
    return () => {
      done = true;
      // The camera may still be starting, so stop it once it has.
      starting.then(
        (controls) => controls.stop(),
        () => {}
      );
    };
  }, []);

  if (problem) {
    return (
      <p role="alert" className="mt-4 text-sm text-red-700">
        {problem}
      </p>
    );
  }

  return (
    <div className="relative mt-4 w-full max-w-xl overflow-hidden rounded-lg bg-slate-950 aspect-[4/3] sm:aspect-video">
      <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
      <div
        className="pointer-events-none absolute inset-x-[10%] top-1/2 h-28 -translate-y-1/2 rounded-md border-2 border-emerald-400"
        aria-hidden="true"
      />
      <p
        role="status"
        className="absolute inset-x-0 bottom-0 bg-slate-950/60 px-3 py-2 text-center text-xs text-white"
      >
        {ready ? 'Hold the barcode inside the green box' : 'Starting camera…'}
      </p>
    </div>
  );
};
