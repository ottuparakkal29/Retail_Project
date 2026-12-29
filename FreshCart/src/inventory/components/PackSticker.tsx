import React from 'react';

import { PrintableLabelItem } from '../types/inventory';
import { cartonFormat } from '../utils/barcode';
import { formatRupees } from '../utils/format';
import { netWeight, shortDate } from '../utils/repack';
import { BarcodeLabel, BarcodeSvg } from './BarcodeLabel';

/** Whether an item's sticker is larger than the plain 2 × 1 inch one, and how. */
export const stickerSize = ({ details, isCarton }: PrintableLabelItem) =>
  isCarton ? 'carton' : details ? 'pack' : 'plain';

/** The sticker of one item, as it is printed. */
export const Sticker: React.FC<{ item: PrintableLabelItem }> = ({ item }) => {
  const { productName, variant, details, isCarton } = item;
  if (!details && !isCarton)
    return (
      <BarcodeLabel
        mode="sticker"
        productName={productName}
        weightLabel={variant.label}
        sku={variant.sku}
        priceRupees={variant.price_rupees}
        barcodeValue={variant.barcode_value}
        barcodeFormat={variant.barcode_format}
        className="h-full rounded-none border-none"
      />
    );

  const code = isCarton ? (variant.carton_barcode ?? '') : variant.barcode_value;
  const weight = netWeight(variant);
  const lines = details
    ? [
        details.batchNumber && `Batch ${details.batchNumber}`,
        details.packedOn && `Packed ${shortDate(details.packedOn)}`,
        details.expiresOn && `Best before ${shortDate(details.expiresOn)}`,
        details.fssai && `FSSAI Lic. No. ${details.fssai}`,
      ].filter(Boolean)
    : [];

  return (
    <div
      className={`flex h-full w-full flex-col justify-between overflow-hidden bg-white text-black ${
        isCarton ? 'p-[0.12in]' : 'p-[0.08in]'
      }`}
    >
      <p
        className={`line-clamp-2 break-words font-display font-bold leading-tight ${
          isCarton ? 'text-[15px]' : 'text-[11px]'
        }`}
      >
        {productName}
      </p>
      <div
        className={`flex items-baseline justify-between gap-2 font-semibold leading-tight ${
          isCarton ? 'text-[12px]' : 'text-[9.5px]'
        }`}
      >
        {isCarton ? (
          <span>
            Carton of {variant.carton_quantity} × {variant.label}
          </span>
        ) : (
          <>
            <span className="whitespace-nowrap">{weight ? `Net wt ${weight}` : variant.label}</span>
            <span className="text-right">
              MRP {formatRupees(variant.price_rupees)}
              <span className="block text-[6.5px] font-normal">Incl. of all taxes</span>
            </span>
          </>
        )}
      </div>
      {lines.length > 0 && (
        <div
          className={`flex flex-wrap gap-x-2 leading-snug tabular-nums ${
            isCarton ? 'text-[10px]' : 'text-[7.5px]'
          }`}
        >
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      )}
      <BarcodeSvg
        value={code}
        format={isCarton ? cartonFormat(code) : variant.barcode_format}
        height={isCarton ? 64 : 46}
      />
    </div>
  );
};
