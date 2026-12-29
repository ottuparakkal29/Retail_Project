import { useEffect, useRef, useState } from 'react';
import {
  BadgeIndianRupee,
  Camera,
  Check,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { ProductThumbnail } from '@/inventory/components/ProductThumbnail';
import { Dialog } from '@/inventory/components/team/Dialog';
import { GREEN, INPUT, LABEL, PLAIN } from '@/inventory/components/team/styles';
import { useClosing } from '@/inventory/components/team/useClosing';
import { Order } from '@/lib/orders';
import {
  MAX_RETURN_PHOTOS,
  MyReturn,
  reasonOf,
  RefundTo,
  requestReturn,
  RETURN_REASONS,
  returnAmount,
  ReturnKind,
  ReturnReason,
  unitsLeft,
  uploadReturnPhoto,
} from '@/lib/returns';

import { formatRupees } from '../../data/mockStoreData';

interface ReturnDialogProps {
  order: Order;
  /** Every return of the customer. */
  returns: MyReturn[];
  /** By pack size id. */
  photos: Map<string, string | undefined>;
  onClose: () => void;
  onSent: () => void;
}

interface Photo {
  file: File;
  link: string;
  /** Where it is once uploaded, so a second try does not send it again. */
  path?: string;
}

const STEP =
  'flex h-10 w-10 items-center justify-center text-slate-700 transition-colors hover:bg-slate-100 disabled:text-slate-300';
const UPI_ID = /^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,64}$/i;

const choice = (chosen: boolean) =>
  `rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
    chosen
      ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D] ring-1 ring-[#15803D]'
      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
  }`;

/** The customer picks items, says what is wrong and chooses money back or a new item. */
export function ReturnDialog({ order, returns, photos, onClose, onSent }: ReturnDialogProps) {
  const { leaving, close } = useClosing(onClose);
  const left = unitsLeft(order, returns);
  const items = order.order_items.filter((item) => (left.get(item.id) ?? 0) > 0);
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    // With one item there is nothing to choose.
    items.length === 1 && left.get(items[0].id) === 1 ? { [items[0].id]: 1 } : {}
  );
  const [reason, setReason] = useState<ReturnReason | null>(null);
  const [kind, setKind] = useState<ReturnKind>('refund');
  const [refundTo, setRefundTo] = useState<RefundTo>('upi');
  const [upiId, setUpiId] = useState('');
  const [note, setNote] = useState('');
  const [pictures, setPictures] = useState<Photo[]>([]);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const fileRef = useRef<HTMLInputElement>(null);

  const links = useRef<string[]>([]);
  useEffect(() => {
    const made = links.current;
    return () => made.forEach((link) => URL.revokeObjectURL(link));
  }, []);

  const units = Object.values(quantities).reduce((sum, quantity) => sum + quantity, 0);
  const { amount, charges } = returnAmount(order, returns, quantities, reason);
  const needsPhoto = !!reason && reasonOf(reason).needsPhoto;
  const isPickup = order.fulfillment_type === 'pickup';

  const addPhotos = (files: FileList | null) => {
    const room = MAX_RETURN_PHOTOS - pictures.length;
    const added = [...(files ?? [])]
      .filter((file) => file.type.startsWith('image/'))
      .slice(0, room)
      .map((file) => ({ file, link: URL.createObjectURL(file) }));
    links.current.push(...added.map(({ link }) => link));
    setPictures((prev) => [...prev, ...added]);
    setProblem('');
  };

  const whatIsMissing = () => {
    if (units === 0) return 'Choose what you want to return.';
    if (!reason) return 'Choose what is wrong.';
    if (needsPhoto && pictures.length === 0) return 'Add a photo, so the shop can see it.';
    if (kind === 'refund' && refundTo === 'upi' && !UPI_ID.test(upiId.trim()))
      return 'Enter your UPI ID, for example name@okaxis.';
    return '';
  };

  const handleSend = async () => {
    if (savingRef.current) return;
    const missing = whatIsMissing();
    if (missing || !reason) return setProblem(missing);
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      const sent = await Promise.all(
        pictures.map(async (picture) => ({
          ...picture,
          path: picture.path ?? (await uploadReturnPhoto(picture.file)),
        }))
      );
      setPictures(sent);
      await requestReturn({
        id: requestId,
        orderId: order.id,
        kind,
        reason,
        note,
        quantities,
        photos: sent.map(({ path }) => path),
        refundTo,
        upiId,
      });
      close();
      onSent();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    // Escape closes this box and not the page behind it.
    <div onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}>
      <Dialog
        title="Return or replace"
        detail={`${order.order_number} · ${order.business_profiles?.business_name ?? 'Shop'}`}
        Icon={RotateCcw}
        leaving={leaving}
        onClose={saving ? () => {} : close}
      >
        <p className={LABEL}>1. Which items?</p>
        <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200">
          {items.map((item) => {
            const quantity = quantities[item.id] ?? 0;
            const most = left.get(item.id) ?? 0;
            const change = (to: number) => {
              setQuantities((prev) => ({ ...prev, [item.id]: to }));
              setProblem('');
            };
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5 tabular-nums">
                <ProductThumbnail
                  src={item.variant_id ? photos.get(item.variant_id) : undefined}
                  alt={item.product_name}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[13px] font-semibold">{item.product_name}</p>
                  <p className="text-xs text-slate-500">
                    {[item.variant_label, most === 1 ? '1 bought' : `up to ${most}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center overflow-hidden rounded-xl border border-slate-300">
                  <button
                    type="button"
                    disabled={saving || quantity === 0}
                    onClick={() => change(quantity - 1)}
                    aria-label={`One less ${item.product_name}`}
                    className={STEP}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span
                    aria-label={`${item.product_name} to return`}
                    className="w-8 text-center text-sm font-semibold"
                  >
                    {quantity}
                  </span>
                  <button
                    type="button"
                    disabled={saving || quantity >= most}
                    onClick={() => change(quantity + 1)}
                    aria-label={`One more ${item.product_name}`}
                    className={STEP}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <p className={`${LABEL} mt-5`}>2. What is wrong?</p>
        <div
          role="group"
          aria-label="What is wrong"
          className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
        >
          {RETURN_REASONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={reason === id}
              disabled={saving}
              onClick={() => {
                setReason(id);
                setProblem('');
              }}
              className={`h-11 ${choice(reason === id)}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {pictures.map((picture, index) => (
            <span key={picture.link} className="animate-rise-in relative h-16 w-16">
              <img
                src={picture.link}
                alt={`Photo ${index + 1}`}
                className="h-full w-full rounded-xl border border-slate-200 object-cover"
              />
              <button
                type="button"
                disabled={saving}
                aria-label={`Remove photo ${index + 1}`}
                onClick={() => setPictures((prev) => prev.filter((other) => other !== picture))}
                className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-white shadow"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          {pictures.length < MAX_RETURN_PHOTOS && (
            <button
              type="button"
              disabled={saving}
              onClick={() => fileRef.current?.click()}
              className="flex h-16 items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 text-[13px] font-semibold text-slate-700 transition-colors hover:border-[#15803D] hover:bg-[#F0FDF4]"
            >
              <Camera className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
              Add photo
              <span className="font-normal text-slate-500">
                {needsPhoto ? 'needed' : 'optional'}
              </span>
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Photos of the item"
            onChange={(e) => {
              addPhotos(e.target.files);
              // So that the same photo can be chosen again after it was removed.
              e.target.value = '';
            }}
          />
        </div>
        <input
          type="text"
          autoComplete="off"
          aria-label="Tell the shop more"
          placeholder="Tell the shop more (optional)"
          maxLength={300}
          disabled={saving}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={`${INPUT} !mt-3`}
        />

        <p className={`${LABEL} mt-5`}>3. What do you want?</p>
        <div role="group" aria-label="What you want" className="mt-2 grid grid-cols-2 gap-2">
          {(
            [
              { id: 'refund', label: 'Money back', Icon: BadgeIndianRupee },
              { id: 'replace', label: 'New item', Icon: RefreshCw },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              disabled={saving}
              onClick={() => {
                setKind(id);
                setProblem('');
              }}
              className={`flex h-14 items-center justify-center gap-2 !text-sm ${choice(kind === id)}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* The row grows from 0 to the height of its content, which makes it slide. */}
        <div
          inert={kind !== 'refund'}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
            kind === 'refund' ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div
              role="group"
              aria-label="Get the money by"
              className="mt-2 grid grid-cols-2 gap-2 p-px"
            >
              {(
                [
                  { id: 'upi', label: 'GPay / UPI' },
                  { id: 'cash', label: 'Cash' },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={refundTo === id}
                  disabled={saving}
                  onClick={() => {
                    setRefundTo(id);
                    setProblem('');
                  }}
                  className={`h-10 ${choice(refundTo === id)}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {refundTo === 'upi' && (
              <label className={`${LABEL} mt-3 px-px pb-1`}>
                Your UPI ID
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="name@okaxis"
                  disabled={saving}
                  value={upiId}
                  onChange={(e) => {
                    setUpiId(e.target.value);
                    setProblem('');
                  }}
                  className={`${INPUT} font-normal`}
                />
              </label>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-[#F0FDF4] px-4 py-3 text-[#15803D]">
          <span className="text-[13px] font-semibold">
            {kind === 'refund' ? 'You get back' : 'You get'}
            <span className="block font-normal text-slate-600">
              {kind === 'replace'
                ? 'If it is sold out, the shop gives your money back.'
                : charges > 0
                  ? `With ${formatRupees(charges)} delivery and handling.`
                  : 'The price of the items.'}
            </span>
          </span>
          <span className="shrink-0 font-display text-2xl font-bold tabular-nums">
            {kind === 'refund' ? formatRupees(amount) : `${units} new`}
          </span>
        </div>
        <p className="mt-3 flex gap-2 text-xs text-slate-600">
          <Check className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
          {isPickup
            ? 'After the shop accepts it, bring the item to the shop.'
            : 'After the shop accepts it, someone comes to your door.'}
        </p>

        {problem && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
          >
            {problem}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSend()}
            className={`${GREEN} flex-1`}
          >
            {saving ? 'Sending…' : 'Send request'}
          </button>
          <button type="button" disabled={saving} onClick={close} className={`${PLAIN} flex-1`}>
            Go back
          </button>
        </div>
      </Dialog>
    </div>
  );
}
