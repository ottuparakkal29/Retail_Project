import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Printer, Wheat } from 'lucide-react';

import { errorMessage, StockChange } from '../../api';
import { linkPack, loadRepacks, Repack } from '../../repackApi';
import {
  HsnCode,
  PrintableLabelItem,
  Product,
  ProductVariant,
  ToastMessage,
} from '../../types/inventory';
import { formatKg } from '../../utils/format';
import { packedCode, shortDate } from '../../utils/repack';
import { CARD, GREEN, PLAIN } from '../team/styles';
import { CreateProduct, LooseDialog } from './LooseDialog';
import { PackDialog, PackSizeStart } from './PackDialog';
import { RepackForm } from './RepackForm';

interface RepackingViewProps {
  shopId: string;
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  takenBarcodes: Set<string>;
  onCreateProduct: CreateProduct;
  onRefresh: () => Promise<unknown>;
  onStockChanged: (changes: StockChange[]) => void;
  onOpenPrintModal: (items: PrintableLabelItem[]) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

/** Turns sacks of loose goods into packs with their own barcode. */
export const RepackingView: React.FC<RepackingViewProps> = ({
  shopId,
  products,
  variants,
  hsnCodes,
  takenBarcodes,
  onCreateProduct,
  onRefresh,
  onStockChanged,
  onOpenPrintModal,
  onToast,
}) => {
  const [chosenId, setChosenId] = useState('');
  const [dialog, setDialog] = useState<'loose' | 'packs' | null>(null);
  const [startSize, setStartSize] = useState<PackSizeStart>();
  // null until it has loaded.
  const [repacks, setRepacks] = useState<Repack[] | null>(null);
  const [problem, setProblem] = useState('');

  // Only the newest load may update the screen.
  const loadId = useRef(0);
  const refreshRepacks = useCallback(() => {
    const id = ++loadId.current;
    return loadRepacks(shopId).then(
      (loaded) => {
        if (id !== loadId.current) return;
        setRepacks(loaded);
        setProblem('');
      },
      (error) => {
        if (id === loadId.current) setProblem(errorMessage(error));
      }
    );
  }, [shopId]);
  useEffect(() => {
    void refreshRepacks();
  }, [refreshRepacks]);

  const items = useMemo(() => {
    const byId = new Map(products.map((product) => [product.id, product]));
    return variants.flatMap((variant) => {
      const product = byId.get(variant.product_id);
      return product ? [{ variant, product }] : [];
    });
  }, [products, variants]);
  const looseItems = items
    .filter(({ variant }) => variant.is_loose)
    .sort((a, b) => a.product.name.localeCompare(b.product.name));
  const chosen = looseItems.find(({ variant }) => variant.id === chosenId) ?? looseItems[0];

  const handleUnlink = async (variant: ProductVariant) => {
    try {
      await linkPack(chosen.variant.id, variant.id, false);
    } catch (error) {
      onToast({ type: 'error', title: 'Not changed', description: errorMessage(error) });
      return;
    }
    await onRefresh().catch(() => {});
    onToast({
      type: 'success',
      title: 'Pack size removed here',
      description: `${variant.label} is still in your inventory. Add it back with "Add pack size".`,
    });
  };

  const stickersOf = (repack: Repack): PrintableLabelItem[] =>
    repack.items.flatMap(({ variant_id, quantity }) => {
      const item = items.find(({ variant }) => variant.id === variant_id);
      return item
        ? [
            {
              productName: item.product.name,
              variant: item.variant,
              copies: Math.min(quantity, 500),
              pack: {
                batchNumber: repack.batch_number,
                packedOn: repack.packed_on,
                expiresOn: repack.expires_on ?? '',
              },
            },
          ]
        : [];
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Repacking</h1>
          <p className="mt-1 text-sm text-slate-600">
            Set your selling prices and turn loose goods into packs, with barcode stickers.
          </p>
        </div>
        {chosen && (
          <button type="button" onClick={() => setDialog('loose')} className={PLAIN}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add loose item
          </button>
        )}
      </div>

      {!chosen ? (
        <div className={`${CARD} flex flex-col items-center px-6 py-14 text-center`}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F0FDF4] text-[#15803D]">
            <Wheat className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-semibold text-slate-900">No loose items yet</h2>
          <p className="mt-1 max-w-sm text-sm text-slate-600">
            Add what you buy in sacks, like 100 kg of Cherupayar. Then say which packs you make from
            it.
          </p>
          <button type="button" onClick={() => setDialog('loose')} className={`${GREEN} mt-5`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add loose item
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div
            role="group"
            aria-label="Loose items"
            className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:px-0"
          >
            {looseItems.map(({ variant, product }) => (
              <button
                key={variant.id}
                type="button"
                aria-pressed={variant.id === chosen.variant.id}
                onClick={() => setChosenId(variant.id)}
                className={`w-52 shrink-0 rounded-2xl border p-3.5 text-left transition-colors lg:w-full ${
                  variant.id === chosen.variant.id
                    ? 'border-[#15803D] bg-[#F0FDF4]'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span className="block break-words text-sm font-semibold text-slate-900">
                  {product.name}
                </span>
                <span
                  className={`mt-0.5 block text-sm tabular-nums ${
                    variant.stock_quantity <= variant.low_stock_threshold
                      ? 'text-amber-800'
                      : 'text-slate-600'
                  }`}
                >
                  {formatKg(variant.stock_quantity)}
                </span>
              </button>
            ))}
          </div>
          <RepackForm
            key={chosen.variant.id}
            loose={chosen.variant}
            looseProduct={chosen.product}
            packs={items
              .filter(({ variant }) => variant.bulk_variant_id === chosen.variant.id)
              .sort(
                (a, b) =>
                  a.product.name.localeCompare(b.product.name) ||
                  a.variant.price_rupees - b.variant.price_rupees
              )}
            packedRate={
              hsnCodes.find(
                ({ hsn_code }) => hsn_code === packedCode(chosen.product.hsn_code, hsnCodes)
              )?.gst_rate ??
              chosen.product.gst_rate ??
              0
            }
            onAddPacks={(start) => {
              setStartSize(start);
              setDialog('packs');
            }}
            onUnlink={handleUnlink}
            onRefresh={onRefresh}
            onStockChanged={onStockChanged}
            onRepacked={(repack) => {
              // Also makes a load that started before this get ignored.
              loadId.current++;
              setRepacks((prev) => [repack, ...(prev ?? []).filter(({ id }) => id !== repack.id)]);
              void refreshRepacks();
            }}
            onToast={onToast}
            onPrint={(repack) => onOpenPrintModal(stickersOf(repack))}
          />
        </div>
      )}

      {problem && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {problem}
          <button
            type="button"
            onClick={() => void refreshRepacks()}
            className="font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      {repacks && repacks.length > 0 && (
        <section aria-label="Packed before" className={`${CARD} overflow-hidden`}>
          <h2 className="border-b border-slate-200 px-4 py-3.5 text-sm font-semibold text-slate-900 sm:px-6">
            Packed before
          </h2>
          <ul className="divide-y divide-slate-200">
            {repacks.map((repack) => {
              const stickers = stickersOf(repack);
              return (
                <li
                  key={repack.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6"
                >
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="break-words text-sm font-semibold text-slate-900">
                      {formatKg(repack.used_kg)} of {repack.loose_name}
                    </p>
                    <p className="break-words text-xs tabular-nums text-slate-600">
                      {repack.items
                        .map(({ quantity, label }) => `${quantity} × ${label}`)
                        .join(', ')}
                    </p>
                    <p className="break-words text-xs tabular-nums text-slate-500">
                      Batch {repack.batch_number} · Packed {shortDate(repack.packed_on)}
                      {repack.expires_on && ` · Best before ${shortDate(repack.expires_on)}`}
                    </p>
                  </div>
                  {stickers.length > 0 && (
                    <button
                      type="button"
                      aria-label={`Stickers for batch ${repack.batch_number}`}
                      onClick={() => onOpenPrintModal(stickers)}
                      className={PLAIN}
                    >
                      <Printer className="h-4 w-4" aria-hidden="true" />
                      Stickers
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {dialog === 'loose' && (
        <LooseDialog
          hsnCodes={hsnCodes}
          takenBarcodes={takenBarcodes}
          onCreateProduct={onCreateProduct}
          onClose={() => setDialog(null)}
          onAdded={setChosenId}
        />
      )}
      {dialog === 'packs' && chosen && (
        <PackDialog
          start={startSize}
          loose={chosen.variant}
          looseProduct={chosen.product}
          products={products}
          variants={variants}
          hsnCodes={hsnCodes}
          takenBarcodes={takenBarcodes}
          onCreateProduct={onCreateProduct}
          onRefresh={onRefresh}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
};
