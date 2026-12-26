import React, { useMemo } from 'react';
import { QRCodeWriter, BarcodeFormat } from '@zxing/library';
import { CheckCircle2, Smartphone } from 'lucide-react';

import { BILLING_LINK_QUERY } from '../utils/device';

function qrPath(text: string): { path: string; size: number } {
  // Size 0 gives the smallest code, one unit per square.
  const matrix = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, new Map());
  let path = '';
  for (let y = 0; y < matrix.getHeight(); y++) {
    for (let x = 0; x < matrix.getWidth(); x++) {
      if (matrix.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { path, size: matrix.getWidth() };
}

interface ConnectPhoneProps {
  connected: boolean;
  onUseThisCamera: () => void;
}

// Shown on a computer: how to use a phone as the scanner, and whether one is connected.
export const ConnectPhone: React.FC<ConnectPhoneProps> = ({ connected, onUseThisCamera }) => {
  // A phone can only open a real https address, not localhost or the page inside the Android app.
  const link =
    window.location.protocol === 'https:'
      ? `${window.location.origin}/inventory${BILLING_LINK_QUERY}`
      : null;
  const qr = useMemo(() => (link ? qrPath(link) : null), [link]);

  if (connected) {
    return (
      <div
        role="status"
        className="mt-4 flex max-w-xl items-center gap-3 rounded-md border border-emerald-600 bg-[#F0FDF4] px-4 py-4"
      >
        <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-emerald-800">Phone connected</p>
          <p className="text-xs text-slate-600">
            Items scanned with the phone appear on this bill.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 max-w-xl rounded-md border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-5">
        {qr && (
          <svg
            role="img"
            aria-label="QR code to connect a phone"
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            shapeRendering="crispEdges"
            className="h-40 w-40 shrink-0 bg-white"
          >
            <path d={qr.path} fill="#000" />
          </svg>
        )}
        <div className="min-w-0 flex-1 basis-52">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Smartphone className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Connect your phone
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>
              {qr
                ? 'Point the phone’s normal camera at this code and open the link.'
                : 'Open this dashboard on the phone and go to Billing.'}
            </li>
            <li>Sign in with this shop account.</li>
            <li>{qr ? 'Allow the camera.' : 'Choose Phone scanner and allow the camera.'}</li>
          </ol>
          <p role="status" className="mt-3 text-xs text-slate-500">
            Waiting for a phone…
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onUseThisCamera}
        className="mt-3 text-xs font-medium text-emerald-700 hover:text-emerald-800"
      >
        Use this computer’s camera instead
      </button>
    </div>
  );
};
