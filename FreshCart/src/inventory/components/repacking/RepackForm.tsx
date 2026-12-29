import React, { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Barcode,
  History,
  Package,
  PackagePlus,
  Printer,
  Scale,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';

import { errorCode, errorMessage, setPrice, StockChange } from '../../api';
import { Repack, repackStock } from '../../repackApi';
import { Product, ProductVariant, ToastMessage } from '../../types/inventory';
import { formatKg, formatRupees } from '../../utils/format';
import { round } from '../../utils/gst';
import { addDays, addMonths, packKg, priceToSave } from '../../utils/repack';
import { sellingOf } from '../../utils/sellingWays';
import { Sticker } from '../PackSticker';
import { ProductThumbnail } from '../ProductThumbnail';
import { today } from '../purchases/draft';
import { count, GREEN, INPUT, PLAIN } from '../team/styles';
import { MarginLab } from './MarginLab';
import { PackCard } from './PackCard';
import { PackSizeStart } from './PackDialog';
import { SackGauge } from './SackGauge';

export type StudioTab = 'pack' | 'margin' | 'history';

const DOTS = ['bg-[#15803D]', 'bg-[#0D9488]', 'bg-[#65A30D]', 'bg-[#0284C7]'];
const PANEL = 'rounded-2xl border border-stone-200 bg-white';
const SMALL_LABEL = 'text-xs font-semibold text-stone-700';

interface RepackFormProps {
  loose: ProductVariant;
  looseProduct: Product;
  packs: { variant: ProductVariant; product: Product }[];
  /** The GST rate of packed goods, for sizes the shop does not make yet. */
  packedRate: number;
  /** The shop's food licence number for the label, or empty. */
  fssai: string;
  tab: StudioTab;
  onTab: (tab: StudioTab) => void;
  batchCount: number;
  /** What was packed before. */
  history: ReactNode;
  onRestock: () => void;
  onAddPacks: (start?: PackSizeStart) => void;
  onUnlink: (variant: ProductVariant) => Promise<void>;
  onRefresh: () => Promise<unknown>;
  onStockChanged: (changes: StockChange[]) => void;
  onRepacked: (repack: Repack) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
  /** The changes hold the newest prices, before they are on screen. */
  onPrint: (repack: Repack, changes?: StockChange[]) => void;
}

/** How many of each pack to make, what that earns, and the label it gets. */
export const RepackForm: React.FC<RepackFormProps> = ({
  loose,
  looseProduct,
  packs,
  packedRate,
  fssai,
  tab,
  onTab,
  batchCount,
  history,
  onRestock,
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
  // As typed, by the pack's id. A price that was not typed is the pack's own.
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [packing, setPacking] = useState<Record<string, string>>({});
  /** The pack whose label is shown. */
  const [shownId, setShownId] = useState('');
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

  const available = loose.stock_quantity;
  const looseCost = loose.cost_rupees ?? 0;
  const lines = packs.map(({ variant, product }, index) => {
    const oneKg = packKg(variant) ?? 0;
    const quantity = Number(counts[variant.id] ?? 0);
    const priceText =
      prices[variant.id] ?? (variant.price_rupees > 0 ? String(variant.price_rupees) : '');
    const price = Number(priceText);
    const selling = (amount: number) =>
      sellingOf({
        kg: amount * oneKg,
        costPerKg: looseCost,
        costRate: looseProduct.gst_rate ?? 0,
        packKg: oneKg,
        price,
        rate: product.gst_rate ?? 0,
        packing: Number(packing[variant.id] ?? 0),
      });
    return {
      variant,
      product,
      oneKg,
      quantity,
      priceText,
      price,
      kg: quantity * oneKg,
      result: selling(quantity),
      // Of 100 packs, as the paise of a single one are rounded.
      profit: looseCost > 0 && price > 0 ? round(selling(100).profit / 100) : null,
      dot: DOTS[index % DOTS.length],
    };
  });
  const made = lines.filter(({ quantity }) => quantity > 0);
  const used = Number(made.reduce((sum, { kg }) => sum + kg, 0).toFixed(3));
  const left = Number((available - used).toFixed(3));
  const packCount = made.reduce((sum, { quantity }) => sum + quantity, 0);
  const total = (key: 'sales' | 'goods' | 'packing' | 'gst' | 'profit') =>
    round(made.reduce((sum, { result }) => sum + result[key], 0));
  const isKnown = looseCost > 0 && made.length > 0 && made.every(({ price }) => price > 0);
  const shown = lines.find(({ variant }) => variant.id === shownId) ?? made[0] ?? lines[0];

  const days = (made.length > 0 ? made : lines).flatMap(
    ({ variant }) => variant.shelf_life_days ?? []
  );
  const expiresOn =
    typedExpiry ?? (packedOn && days.length > 0 ? addDays(packedOn, Math.min(...days)) : '');

  const change = () => {
    setProblem('');
    setDone(null);
  };
  const setText =
    (set: React.Dispatch<React.SetStateAction<Record<string, string>>>) =>
    (id: string, text: string) => {
      set((prev) => ({ ...prev, [id]: text }));
      change();
    };
  const setCount = setText(setCounts);
  const setPriceText = setText(setPrices);
  const setPackingText = setText(setPacking);
  const forgetPrices = (ids: string[]) =>
    setPrices((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id)))
    );

  useEffect(() => {
    if (done) doneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [done]);

  /** Moves the stock, saves the new prices and opens the stickers. */
  const handlePack = async () => {
    if (savingRef.current) return;
    if (made.length === 0) return setProblem('Choose how many packs you made.');
    if (left < 0)
      return setProblem(
        `These packs need ${formatKg(used)}, but only ${formatKg(available)} is left.`
      );
    const unpriced = made.find(({ price }) => !(price > 0));
    if (unpriced) return setProblem(`Enter the MRP of the ${unpriced.variant.label}.`);
    if (!packedOn || packedOn > today())
      return setProblem('The packing date cannot be after today.');
    if (expiresOn && expiresOn <= packedOn)
      return setProblem('The best-before date must be after the packing date.');
    savingRef.current = true;
    setSaving(true);
    change();
    try {
      const { repack, changes } = await repackStock({
        requestId,
        looseId: loose.id,
        items: made.map(({ variant, product, quantity, price }) => ({
          variantId: variant.id,
          quantity,
          // Without one the pack keeps the price it has.
          price: price === variant.price_rupees ? undefined : priceToSave(product, price),
        })),
        batchNumber: batchNumber.trim(),
        packedOn,
        expiresOn,
      });
      onStockChanged(changes);
      onRepacked(repack);
      setDone(repack);
      setRequestId(crypto.randomUUID());
      setCounts({});
      forgetPrices(made.map(({ variant }) => variant.id));
      setBatchNumber('');
      setTypedExpiry(null);
      // Saved by an earlier try whose answer got lost, so the new stock is not in this one.
      if (changes.length === 0) onRefresh().catch(() => {});
      else onPrint(repack, changes);
    } catch (error) {
      // What was on screen was out of date.
      if (['INSUFFICIENT_STOCK', 'NOT_FOUND'].includes(errorCode(error) ?? ''))
        onRefresh().catch(() => {});
      setProblem(errorMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  /** Resolves to an error message, or an empty text when saved. */
  const savePrice = async (
    variant: ProductVariant,
    product: Product,
    price: number
  ): Promise<string> => {
    if (savingRef.current) return '';
    savingRef.current = true;
    setSaving(true);
    try {
      await setPrice(variant.id, priceToSave(product, price));
      // Already saved: a failed refresh is no reason to report an error.
      await onRefresh().catch(() => {});
      forgetPrices([variant.id]);
      onToast({
        type: 'success',
        title: 'Selling price saved',
        description: `Customers now pay ${formatRupees(price)} for ${
          variant.is_loose ? '1 kg' : variant.label
        } of ${product.name}.`,
      });
      return '';
    } catch (error) {
      return errorMessage(error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  /** One print holds up to 500 of each pack. */
  const stickerCount = (repack: Repack) =>
    repack.items.reduce((sum, { quantity }) => sum + Math.min(quantity, 500), 0);

  const tabs = [
    { id: 'pack', label: 'Pack Sacks', Icon: Package },
    { id: 'margin', label: 'Margin Lab', Icon: SlidersHorizontal },
    { id: 'history', label: `Batch Log (${batchCount})`, Icon: History },
  ] as const;

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
      <div className="min-w-0 space-y-5 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Show"
            className={`${PANEL} flex w-full gap-1 p-1.5 sm:w-auto`}
          >
            {tabs.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => onTab(id)}
                className={`flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-xs font-bold transition-colors sm:px-3 ${
                  tab === id ? 'bg-[#15803D] text-white' : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Icon className="hidden h-3.5 w-3.5 sm:block" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onRestock} className={`${PLAIN} !h-9 !text-xs`}>
              <Scale className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              Restock
            </button>
            <button
              type="button"
              onClick={() => onAddPacks()}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
            >
              <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              New pack size
            </button>
          </div>
        </div>

        {tab === 'pack' && (
          <div className="animate-rise-in space-y-4">
            <div className={`${PANEL} flex items-center justify-between gap-5 p-4 sm:p-6`}>
              <div className="flex min-w-0 items-center gap-4 sm:gap-5">
                <SackGauge used={used} total={available} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#15803D]">{looseProduct.category}</p>
                  <h2 className="break-words text-xl font-extrabold tracking-tight text-stone-900 sm:text-2xl">
                    {looseProduct.name}
                  </h2>
                  <p className="mt-1 text-sm tabular-nums text-stone-600">
                    <strong className="text-stone-900">{formatKg(available)}</strong> loose
                    {looseCost > 0 && ` · you paid ${formatRupees(looseCost)} a kg`}
                  </p>
                  <p
                    role="status"
                    className={`mt-1 text-sm font-semibold tabular-nums ${
                      left < 0 ? 'text-red-700' : 'text-[#15803D]'
                    }`}
                  >
                    {left < 0
                      ? `${formatKg(-left)} too much, make fewer packs`
                      : `${formatKg(left)} stays loose`}
                  </p>
                </div>
              </div>
              <ProductThumbnail
                src={looseProduct.image_url}
                alt={looseProduct.name}
                className="!hidden !h-24 !w-32 !rounded-2xl sm:!flex"
              />
            </div>

            {lines.length === 0 ? (
              <div className={`${PANEL} px-6 py-10 text-center`}>
                <p className="text-sm text-stone-600">
                  No pack sizes yet. Add the sizes you make, like 500 g and 1 kg.
                </p>
                <button type="button" onClick={() => onAddPacks()} className={`${GREEN} mt-4`}>
                  <PackagePlus className="h-4 w-4" aria-hidden="true" />
                  New pack size
                </button>
              </div>
            ) : (
              <>
                <ul className="space-y-3">
                  {lines.map((line) => (
                    <PackCard
                      key={line.variant.id}
                      variant={line.variant}
                      productName={line.product.name}
                      dot={line.dot}
                      countText={counts[line.variant.id] ?? ''}
                      priceText={line.priceText}
                      packingText={packing[line.variant.id] ?? ''}
                      kg={line.kg}
                      // A small part is added, as 0.3 / 0.1 is a bit less than 3.
                      most={Math.min(
                        Math.max(Math.floor((left + line.kg) / line.oneKg + 1e-6), 0),
                        99999
                      )}
                      profit={line.profit}
                      isShown={shown?.variant.id === line.variant.id}
                      disabled={saving}
                      onShow={() => setShownId(line.variant.id)}
                      onCount={(text) => setCount(line.variant.id, text)}
                      onPrice={(text) => setPriceText(line.variant.id, text)}
                      onPacking={(text) => setPackingText(line.variant.id, text)}
                      onSavePrice={() =>
                        void savePrice(line.variant, line.product, line.price).then(setProblem)
                      }
                      onUnlink={() => void onUnlink(line.variant)}
                    />
                  ))}
                </ul>

                <div className={`${PANEL} grid grid-cols-1 gap-4 p-4 sm:grid-cols-3 sm:p-5`}>
                  <label className={SMALL_LABEL}>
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
                  <label className={SMALL_LABEL}>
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
                  <div className={SMALL_LABEL}>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="best-before" className="whitespace-nowrap">
                        Best before
                      </label>
                      <span className="flex">
                        {[
                          { months: 3, label: '+3m', name: '3 months' },
                          { months: 6, label: '+6m', name: '6 months' },
                          { months: 12, label: '+1y', name: '1 year' },
                        ].map(({ months, label, name }) => (
                          <button
                            key={months}
                            type="button"
                            disabled={saving || !packedOn}
                            aria-label={`Best before: ${name} after packing`}
                            onClick={() => {
                              setTypedExpiry(addMonths(packedOn, months));
                              change();
                            }}
                            className="rounded px-1 text-xs font-bold text-[#15803D] hover:bg-[#F0FDF4]"
                          >
                            {label}
                          </button>
                        ))}
                      </span>
                    </div>
                    <input
                      id="best-before"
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
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'margin' && (
          <MarginLab
            loose={loose}
            looseProduct={looseProduct}
            packs={packs}
            packedRate={packedRate}
            saving={saving}
            prices={prices}
            packing={packing}
            onPrice={setPriceText}
            onPacking={setPackingText}
            onUsePack={(variant, wanted) => {
              const most = Math.floor(available / (packKg(variant) ?? 1) + 1e-6);
              setCounts({ [variant.id]: String(Math.min(wanted, most, 99999)) });
              setShownId(variant.id);
              change();
              onTab('pack');
            }}
            onSellLoose={(price) => savePrice(loose, looseProduct, price)}
            onAddPacks={onAddPacks}
          />
        )}

        {tab === 'history' && history}
      </div>

      {shown && (
        <aside aria-label="Label and profit" className="min-w-0 xl:sticky xl:top-6 xl:col-span-5">
          <div className={`${PANEL} p-4 sm:p-6`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
                <Barcode className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                Label preview
              </h2>
              <span className="text-xs tabular-nums text-stone-600">
                {count(shown.quantity, 'sticker')}
              </span>
            </div>
            <div className="mt-3 flex justify-center rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50 py-4">
              {/* The sticker itself, which is 2 by 1.5 inches, shown bigger. */}
              <div className="h-[1.8in] w-[2.4in] min-[380px]:h-[2.25in] min-[380px]:w-[3in]">
                <div className="h-[1.5in] w-[2in] origin-top-left scale-[1.2] overflow-hidden rounded-[3px] shadow-md min-[380px]:scale-150">
                  <Sticker
                    item={{
                      productName: shown.product.name,
                      variant: { ...shown.variant, price_rupees: shown.price },
                      details: {
                        batchNumber: batchNumber.trim() || 'made when saved',
                        packedOn,
                        expiresOn,
                        fssai,
                      },
                    }}
                  />
                </div>
              </div>
            </div>

            <dl className="mt-4 space-y-2 border-t border-stone-100 pt-4 text-sm tabular-nums text-stone-600">
              {[
                { label: 'Packs in this run', value: `${packCount} (${formatKg(used)})` },
                { label: 'Customers will pay', value: isKnown && formatRupees(total('sales')) },
                {
                  label: 'Goods and packing',
                  value: isKnown && formatRupees(-round(total('goods') + total('packing'))),
                },
                { label: 'GST to pay', value: isKnown && formatRupees(round(-total('gst'))) },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt>{label}</dt>
                  <dd className="font-medium text-stone-900">{value || '–'}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-3 border-t border-stone-200 pt-3">
                <dt className="flex items-center gap-1.5 font-bold text-stone-900">
                  <TrendingUp className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  {isKnown && total('profit') < 0 ? 'You lose' : 'You earn'}
                </dt>
                <dd
                  className={`font-display text-xl font-extrabold ${
                    isKnown && total('profit') < 0 ? 'text-red-700' : 'text-[#15803D]'
                  }`}
                >
                  {isKnown ? formatRupees(Math.abs(total('profit'))) : '–'}
                </dd>
              </div>
            </dl>
            {looseCost === 0 && (
              <p className="mt-2 text-xs text-stone-600">
                To see your profit, add what you paid for 1 kg in Inventory.
              </p>
            )}

            <button
              type="button"
              disabled={saving || packCount === 0 || left < 0}
              onClick={() => void handlePack()}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#15803D] text-sm font-bold text-white transition-colors hover:bg-[#166534] disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-600"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              {saving
                ? 'Saving…'
                : packCount > 0
                  ? `Pack ${count(packCount, 'pack')} & print`
                  : 'Pack & print'}
            </button>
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
                className="animate-rise-in mt-4 flex scroll-my-6 flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3"
              >
                <p className="min-w-0 flex-1 basis-44 text-sm tabular-nums text-[#14532D]">
                  <strong className="font-semibold">
                    {count(
                      done.items.reduce((sum, { quantity }) => sum + quantity, 0),
                      'pack'
                    )}{' '}
                    made
                  </strong>{' '}
                  from {formatKg(done.used_kg)}. Batch {done.batch_number}.
                </p>
                <button type="button" onClick={() => onPrint(done)} className={PLAIN}>
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print {count(stickerCount(done), 'sticker')}
                </button>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
