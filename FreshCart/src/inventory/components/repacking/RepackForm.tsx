import React, { useEffect, useRef, useState } from 'react';
import { PackageCheck, PackagePlus, Printer, Unlink } from 'lucide-react';

import { errorCode, errorMessage, setPrice, StockChange } from '../../api';
import { NewRepack, Repack, repackStock } from '../../repackApi';
import { Product, ProductVariant, ToastMessage } from '../../types/inventory';
import { formatKg, formatRupees } from '../../utils/format';
import { addDays, packKg, priceToSave } from '../../utils/repack';
import { today } from '../purchases/draft';
import { CARD, count, GREEN, INPUT, LABEL, PLAIN } from '../team/styles';
import { PackSizeStart } from './PackDialog';
import { ProfitHelper } from './ProfitHelper';

interface RepackFormProps {
  loose: ProductVariant;
  looseProduct: Product;
  packs: { variant: ProductVariant; product: Product }[];
  /** The GST rate of packed goods, for sizes the shop does not make yet. */
  packedRate: number;
  onAddPacks: (start?: PackSizeStart) => void;
  onUnlink: (variant: ProductVariant) => Promise<void>;
  onRefresh: () => Promise<unknown>;
  onStockChanged: (changes: StockChange[]) => void;
  onRepacked: (repack: Repack) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
  onPrint: (repack: Repack) => void;
}

/** How many of each pack were made, and what that takes from the loose stock. */
export const RepackForm: React.FC<RepackFormProps> = ({
  loose,
  looseProduct,
  packs,
  packedRate,
  onAddPacks,
  onUnlink,
  onRefresh,
  onStockChanged,
  onRepacked,
  onToast,
  onPrint,
}) => {
  // The same for every try, so a second press cannot pack the goods twice.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID() as string);
  // How many of each pack, by its id.
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [batchNumber, setBatchNumber] = useState('');
  const [packedOn, setPackedOn] = useState(today);
  // null until it is typed: then it follows from how long the packs stay good.
  const [typedExpiry, setTypedExpiry] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const doneRef = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<Repack | null>(null);

  const lines = packs.map(({ variant, product }) => {
    const quantity = Number(counts[variant.id] ?? 0);
    return { variant, product, quantity, kg: quantity * (packKg(variant) ?? 0) };
  });
  const made = lines.filter(({ quantity }) => quantity > 0);
  const used = Number(made.reduce((sum, { kg }) => sum + kg, 0).toFixed(3));
  const available = loose.stock_quantity;
  const left = Number((available - used).toFixed(3));

  const days = (made.length > 0 ? made : lines).flatMap(
    ({ variant }) => variant.shelf_life_days ?? []
  );
  const expiresOn =
    typedExpiry ?? (packedOn && days.length > 0 ? addDays(packedOn, Math.min(...days)) : '');

  const change = () => {
    setProblem('');
    setDone(null);
  };

  // The stickers are offered where the user looks, also when the button further down was pressed.
  useEffect(() => {
    if (done) doneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [done]);

  /** Moves the stock and saves the prices. Resolves to an error message, or an empty text. */
  const pack = async (items: NewRepack['items'], bestBefore: string): Promise<string> => {
    if (savingRef.current) return '';
    if (!packedOn || packedOn > today()) return 'The packing date cannot be after today.';
    if (bestBefore && bestBefore <= packedOn)
      return 'The best-before date must be after the packing date.';
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    setDone(null);
    try {
      const { repack, changes } = await repackStock({
        requestId,
        looseId: loose.id,
        items,
        batchNumber: batchNumber.trim(),
        packedOn,
        expiresOn: bestBefore,
      });
      onStockChanged(changes);
      // Saved by an earlier try whose answer got lost, so the new stock is not in this one.
      if (changes.length === 0) onRefresh().catch(() => {});
      onRepacked(repack);
      setDone(repack);
      setRequestId(crypto.randomUUID());
      setCounts({});
      setBatchNumber('');
      setTypedExpiry(null);
      return '';
    } catch (error) {
      // What was on screen was out of date.
      if (['INSUFFICIENT_STOCK', 'NOT_FOUND'].includes(errorCode(error) ?? ''))
        onRefresh().catch(() => {});
      return errorMessage(error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  /** From "What earns more?": the price typed there becomes the price of the pack. */
  const handlePackNow = (variantId: string, quantity: number, price: number) => {
    const item = packs.find(({ variant }) => variant.id === variantId);
    if (!item) return Promise.resolve('');
    const days = item.variant.shelf_life_days;
    return pack(
      [{ variantId, quantity, price: priceToSave(item.product, price) }],
      typedExpiry ?? (packedOn && days ? addDays(packedOn, days) : '')
    );
  };

  const handleSellLoose = async (price: number): Promise<string> => {
    if (savingRef.current) return '';
    savingRef.current = true;
    setSaving(true);
    try {
      await setPrice(loose.id, priceToSave(looseProduct, price));
      // Already saved: a failed refresh is no reason to report an error.
      await onRefresh().catch(() => {});
      onToast({
        type: 'success',
        title: 'Selling price saved',
        description: `Customers now pay ${formatRupees(price)} for 1 kg of ${looseProduct.name}.`,
      });
      return '';
    } catch (error) {
      return errorMessage(error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (made.length === 0) return setProblem('Enter how many packs you made.');
    if (left < 0)
      return setProblem(
        `These packs need ${formatKg(used)}, but only ${formatKg(available)} is left.`
      );
    setProblem(
      await pack(
        made.map(({ variant, quantity }) => ({ variantId: variant.id, quantity })),
        expiresOn
      )
    );
  };

  const packCount = (repack: Repack) =>
    repack.items.reduce((sum, { quantity }) => sum + quantity, 0);

  /** One print holds up to 500 of each pack. */
  const stickerCount = (repack: Repack) =>
    repack.items.reduce((sum, { quantity }) => sum + Math.min(quantity, 500), 0);

  return (
    <div className="min-w-0 space-y-5">
      <form
        noValidate
        aria-label={`Repack ${looseProduct.name}`}
        onSubmit={(e) => void handleSubmit(e)}
        className={`${CARD} p-4 sm:p-6`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-lg font-bold tracking-tight text-slate-900">
              {looseProduct.name}
            </h2>
            <p className="text-sm tabular-nums text-slate-600">
              {formatKg(available)} loose in stock
              {loose.cost_rupees ? `, bought at ${formatRupees(loose.cost_rupees)} a kg` : ''}
            </p>
          </div>
          <button type="button" disabled={saving} onClick={() => onAddPacks()} className={PLAIN}>
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            Add pack size
          </button>
        </div>

        {packs.length === 0 ? (
          <p className="mt-6 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
            No pack sizes yet. Add the sizes you make, like 500 g and 1 kg.
          </p>
        ) : (
          <>
            <ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200">
              {lines.map(({ variant, product, quantity, kg }) => {
                const name = `${product.name}, ${variant.label}`;
                return (
                  <li key={variant.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="break-words text-sm font-semibold text-slate-900">
                        {variant.label}
                      </p>
                      <p className="break-words text-xs tabular-nums text-slate-600">
                        {product.name} ·{' '}
                        {variant.price_rupees > 0
                          ? `MRP ${formatRupees(variant.price_rupees)}`
                          : 'No price yet'}{' '}
                        · {variant.stock_quantity} in stock
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label={`Packs made of ${name}`}
                        placeholder="0"
                        disabled={saving}
                        value={counts[variant.id] ?? ''}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          if (!/^\d{0,5}$/.test(e.target.value)) return;
                          setCounts({ ...counts, [variant.id]: e.target.value });
                          change();
                        }}
                        className={`${INPUT} !mt-0 !w-24 text-center text-base font-semibold tabular-nums`}
                      />
                      <span className="w-20 text-right text-sm tabular-nums text-slate-700">
                        {quantity > 0 ? formatKg(kg) : 'packs'}
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void onUnlink(variant)}
                        aria-label={`Stop packing ${name} from ${looseProduct.name}`}
                        title="Not packed from this any more"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                      >
                        <Unlink className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5" role="status" aria-label="Loose stock used">
              <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-[width,background-color] duration-300 ${
                    left < 0 ? 'bg-red-600' : 'bg-[#16A34A]'
                  }`}
                  style={{
                    width: `${available > 0 ? Math.min((used / available) * 100, 100) : 0}%`,
                  }}
                />
              </div>
              <p className="mt-2 flex justify-between gap-3 text-sm tabular-nums">
                <span className="text-slate-700">{formatKg(used)} used</span>
                <span className={left < 0 ? 'font-semibold text-red-700' : 'text-slate-700'}>
                  {left < 0 ? `${formatKg(-left)} too much` : `${formatKg(left)} stays loose`}
                </span>
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className={LABEL}>
                Batch number
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={30}
                  placeholder="Made for you"
                  disabled={saving}
                  value={batchNumber}
                  onChange={(e) => {
                    setBatchNumber(e.target.value);
                    change();
                  }}
                  className={`${INPUT} font-normal`}
                />
              </label>
              <label className={LABEL}>
                Packed on
                <input
                  type="date"
                  max={today()}
                  disabled={saving}
                  value={packedOn}
                  onChange={(e) => {
                    setPackedOn(e.target.value);
                    change();
                  }}
                  className={`${INPUT} font-normal`}
                />
              </label>
              <label className={LABEL}>
                Best before
                <input
                  type="date"
                  min={packedOn}
                  disabled={saving}
                  value={expiresOn}
                  onChange={(e) => {
                    setTypedExpiry(e.target.value);
                    change();
                  }}
                  className={`${INPUT} font-normal`}
                />
              </label>
            </div>

            <button type="submit" disabled={saving} className={`${GREEN} mt-5 w-full`}>
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving…' : 'Repack & Update Stock'}
            </button>
          </>
        )}
        {problem && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-700">
            {problem}
          </p>
        )}
        {done && (
          <div
            ref={doneRef}
            role="status"
            aria-label="Repacked"
            className="animate-rise-in mt-4 scroll-my-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3"
          >
            <p className="min-w-0 flex-1 basis-52 text-sm tabular-nums text-[#14532D]">
              <strong className="font-semibold">{count(packCount(done), 'pack')} made</strong> from{' '}
              {formatKg(done.used_kg)}. Batch {done.batch_number}.
            </p>
            <button type="button" onClick={() => onPrint(done)} className={GREEN}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print {count(stickerCount(done), 'Barcode Sticker')}
            </button>
          </div>
        )}
      </form>
      <ProfitHelper
        loose={loose}
        looseProduct={looseProduct}
        packs={packs}
        packedRate={packedRate}
        onAddPacks={onAddPacks}
        saving={saving}
        onPack={handlePackNow}
        onSellLoose={handleSellLoose}
      />
    </div>
  );
};
