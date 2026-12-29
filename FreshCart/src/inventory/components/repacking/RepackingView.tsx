import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Package, Plus, Wheat } from 'lucide-react';

import { errorMessage, StockChange } from '../../api';
import { linkPack, loadFssai, loadRepacks, Repack } from '../../repackApi';
import {
  HsnCode,
  PrintableLabelItem,
  Product,
  ProductVariant,
  ToastMessage,
} from '../../types/inventory';
import { formatKg, formatRupees } from '../../utils/format';
import { packedCode } from '../../utils/repack';
import { ProductThumbnail } from '../ProductThumbnail';
import { CARD, count, GREEN } from '../team/styles';
import { BatchLog } from './BatchLog';
import { CreateProduct, LooseDialog } from './LooseDialog';
import { PackDialog, PackSizeStart } from './PackDialog';
import { RepackForm, StudioTab } from './RepackForm';
import { RestockDialog } from './RestockDialog';

interface RepackingViewProps {
  shopId: string;
  shopName: string;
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
  shopName,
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
  const [dialog, setDialog] = useState<'loose' | 'packs' | 'restock' | null>(null);
  const [startSize, setStartSize] = useState<PackSizeStart>();
  const [tab, setTab] = useState<StudioTab>('pack');
  // Only for the label preview; the print dialog loads its own.
  const [fssai, setFssai] = useState('');
  useEffect(() => {
    let cancelled = false;
    loadFssai().then(
      (number) => !cancelled && setFssai(number ?? ''),
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, []);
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
      description: `${variant.label} is still in your inventory. Add it back with "New pack size".`,
    });
  };

  const stickersOf = (repack: Repack, changes: StockChange[] = []): PrintableLabelItem[] =>
    repack.items.flatMap(({ variant_id, quantity }) => {
      const item = items.find(({ variant }) => variant.id === variant_id);
      return item
        ? [
            {
              productName: item.product.name,
              variant:
                changes.find(({ variant }) => variant.id === variant_id)?.variant ?? item.variant,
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
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="flex min-w-0 items-center gap-2 text-xs text-stone-600">
            <Package className="h-3.5 w-3.5 shrink-0 text-[#15803D]" aria-hidden="true" />
            <span className="truncate font-semibold text-stone-900">{shopName}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Repacking Studio</span>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
            Bulk to Retail, Priced Right
          </h1>
          <p className="mt-1 max-w-xl text-sm text-stone-600">
            Turn loose sacks into packs, see what each one earns and print the barcode stickers.
          </p>
        </div>
        {chosen && (
          <div className="flex flex-wrap items-center gap-3">
            <dl className="flex divide-x divide-stone-200 rounded-2xl border border-stone-200 bg-white px-4 py-2.5">
              <div className="pr-4">
                <dt className="text-xs text-stone-600">Loose stock</dt>
                <dd className="font-display text-lg font-extrabold tabular-nums text-stone-900">
                  {formatKg(
                    looseItems.reduce((sum, { variant }) => sum + variant.stock_quantity, 0)
                  )}
                </dd>
              </div>
              <div className="pl-4">
                <dt className="text-xs text-stone-600">You paid for it</dt>
                <dd className="font-display text-lg font-extrabold tabular-nums text-[#15803D]">
                  {formatRupees(
                    Math.round(
                      looseItems.reduce(
                        (sum, { variant }) =>
                          sum + variant.stock_quantity * (variant.cost_rupees ?? 0),
                        0
                      )
                    )
                  )}
                </dd>
              </div>
            </dl>
            <button type="button" onClick={() => setDialog('loose')} className={GREEN}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add loose item
            </button>
          </div>
        )}
      </section>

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
        <>
          <div
            role="group"
            aria-label="Loose items"
            className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 py-0.5 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0.5"
          >
            {looseItems.map(({ variant, product }) => {
              const isChosen = variant.id === chosen.variant.id;
              const sizes = items.filter((item) => item.variant.bulk_variant_id === variant.id);
              return (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={(e) => {
                    setChosenId(variant.id);
                    e.currentTarget.scrollIntoView({
                      behavior: 'smooth',
                      block: 'nearest',
                      inline: 'nearest',
                    });
                  }}
                  className={`flex w-64 shrink-0 items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors ${
                    isChosen
                      ? 'border-[#15803D] bg-[#F0FDF4] ring-1 ring-[#15803D]/15'
                      : 'border-stone-200 bg-white hover:border-[#86EFAC] hover:bg-stone-50'
                  }`}
                >
                  <ProductThumbnail
                    src={product.image_url}
                    alt=""
                    className="!h-12 !w-14 !rounded-xl"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-display text-sm font-bold text-stone-900">
                        {product.name}
                      </span>
                      <span
                        className={`shrink-0 text-xs font-bold tabular-nums ${
                          variant.stock_quantity <= variant.low_stock_threshold
                            ? 'text-amber-800'
                            : isChosen
                              ? 'text-[#15803D]'
                              : 'text-stone-700'
                        }`}
                      >
                        {formatKg(variant.stock_quantity)}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs tabular-nums text-stone-600">
                      {variant.cost_rupees ? `${formatRupees(variant.cost_rupees)} a kg · ` : ''}
                      {count(sizes.length, 'size')}
                    </span>
                  </span>
                </button>
              );
            })}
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
            onPrint={(repack, changes) => {
              const stickers = stickersOf(repack, changes);
              if (stickers.length > 0) onOpenPrintModal(stickers);
            }}
            fssai={fssai}
            tab={tab}
            onTab={setTab}
            batchCount={repacks?.length ?? 0}
            history={
              <BatchLog
                repacks={repacks}
                canPrint={(repack) => stickersOf(repack).length > 0}
                onPrint={(repack) => onOpenPrintModal(stickersOf(repack))}
              />
            }
            onRestock={() => setDialog('restock')}
          />
        </>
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

      {dialog === 'loose' && (
        <LooseDialog
          hsnCodes={hsnCodes}
          takenBarcodes={takenBarcodes}
          onCreateProduct={onCreateProduct}
          onClose={() => setDialog(null)}
          onAdded={setChosenId}
        />
      )}
      {dialog === 'restock' && chosen && (
        <RestockDialog
          loose={chosen.variant}
          looseProduct={chosen.product}
          onStockChanged={onStockChanged}
          onRefresh={onRefresh}
          onClose={() => setDialog(null)}
          onSaved={(kg) =>
            onToast({
              type: 'success',
              title: 'Stock added',
              description: `${formatKg(kg)} of ${chosen.product.name} came in.`,
            })
          }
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
