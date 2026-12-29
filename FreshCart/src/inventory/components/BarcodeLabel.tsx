import React, { useMemo } from 'react';
import { BarcodeFormat } from '../types/inventory';
import { bitsToBarRuns, encodeBarcode, PrintedFormat } from '../utils/barcode';
import { formatRupees } from '../utils/format';

interface BarcodeLabelProps {
  barcodeValue: string;
  barcodeFormat: BarcodeFormat;
  mode?: 'compact' | 'sticker';
  productName?: string;
  weightLabel?: string;
  sku?: string;
  priceRupees?: number;
  className?: string;
}

export const BarcodeSvg: React.FC<{
  value: string;
  format: PrintedFormat;
  height?: number;
  showText?: boolean;
  className?: string;
}> = ({ value, format, height = 44, showText = true, className = '' }) => {
  const encoded = useMemo(() => encodeBarcode(value, format), [value, format]);

  if (!encoded) {
    return (
      <div
        className={`flex items-center justify-center rounded border border-dashed border-red-300 bg-red-50/60 px-2 py-2 text-xs text-red-700 ${className}`}
      >
        Invalid {format === 'EAN13' ? 'EAN-13' : format === 'ITF14' ? 'carton code' : 'Code128'}
      </div>
    );
  }

  // The empty space a scanner needs beside the bars.
  const quietZone = format === 'ITF14' ? 10 : 7;
  const totalModules = encoded.bits.length + quietZone * 2;
  const barHeight = height;
  const guardExtra = format === 'EAN13' ? 6 : 0;
  const textArea = showText ? 16 : 2;
  const viewWidth = totalModules * 2;
  const viewHeight = barHeight + guardExtra + textArea;
  const runs = bitsToBarRuns(encoded.bits, encoded.guardIndices);

  const humanReadable =
    format === 'EAN13'
      ? `${encoded.value[0]}  ${encoded.value.slice(1, 7)}  ${encoded.value.slice(7, 13)}`
      : encoded.value;

  return (
    <svg
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      className={`block w-full h-auto select-none ${className}`}
      role="img"
      aria-label={`${format} barcode ${encoded.value}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <rect x="0" y="0" width={viewWidth} height={viewHeight} fill="#ffffff" />
      {runs.map((run) => (
        <rect
          key={run.x}
          x={(run.x + quietZone) * 2}
          y={0}
          width={run.width * 2}
          height={run.isGuard ? barHeight + guardExtra : barHeight}
          fill="#0f172a"
        />
      ))}
      {showText && (
        <text
          x={viewWidth / 2}
          y={barHeight + guardExtra + 12}
          textAnchor="middle"
          fill="#0f172a"
          fontSize={format === 'EAN13' ? 11 : Math.min(11, Math.max(8, Math.floor(viewWidth / (humanReadable.length * 0.95))))}
          fontFamily="IBM Plex Mono, ui-monospace, monospace"
          fontWeight="500"
        >
          {humanReadable}
        </text>
      )}
    </svg>
  );
};

export const BarcodeLabel: React.FC<BarcodeLabelProps> = ({
  barcodeValue,
  barcodeFormat,
  mode = 'sticker',
  productName = '',
  weightLabel = '',
  sku = '',
  priceRupees = 0,
  className = '',
}) => {
  if (mode === 'compact') {
    return (
      <div className={`rounded border border-slate-200 bg-white px-2 py-1.5 ${className}`}>
        <BarcodeSvg value={barcodeValue} format={barcodeFormat} height={32} showText={true} />
      </div>
    );
  }

  return (
    <div
      className={`aspect-[2/1] w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 flex flex-col justify-between overflow-hidden ${className}`}
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-1.5">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold leading-tight text-slate-900 font-display">
            {productName || 'Untitled Product'}
          </p>
          <p className="mt-0.5 truncate font-mono text-[10px] leading-tight text-slate-600 tabular-nums">
            {weightLabel || 'Variant'} · {sku || 'NO-SKU'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[15px] font-bold leading-none text-slate-900 font-display tabular-nums">
            {priceRupees > 0 && formatRupees(priceRupees)}
          </p>
          <p className="mt-0.5 text-[9px] leading-none text-slate-500">FreshCart</p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center pt-1 min-h-0">
        <BarcodeSvg
          value={barcodeValue}
          format={barcodeFormat}
          height={42}
          showText={true}
          className="max-h-full"
        />
      </div>
    </div>
  );
};
