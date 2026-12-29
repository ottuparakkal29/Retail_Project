import React, { useRef, useState } from 'react';
import {
  BadgeIndianRupee,
  Bike,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Store,
} from 'lucide-react';

import { DocumentImage, PhotoDialog } from '@/account/PhotoDialog';
import { DeliveryPerson } from '@/lib/delivery';
import {
  assignReturn,
  collectReturn,
  decideReturn,
  isOpenReturn,
  reasonOf,
  ReturnKind,
  returnSteps,
  settleOldItem,
  ShopReturn,
} from '@/lib/returns';

import { errorMessage, StockChange } from '../../api';
import { formatRupees, formatTimestamp } from '../../utils/format';
import { AssignForm, CodeForm, SlideOpen, StockInfo } from '../OrderCard';
import { ProductThumbnail } from '../ProductThumbnail';
import { GREEN, INPUT, LABEL, PLAIN } from '../team/styles';
import { ReturnProgress } from './ReturnProgress';

const REFUSE_REASONS = [
  'The item was used or opened',
  'The photo does not show the problem',
  'This item cannot be returned',
];
const RED =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50';

interface ReturnCardProps {
  item: ShopReturn;
  /** By pack size id. */
  stock: Map<string, StockInfo>;
  people: DeliveryPerson[];
  links: Map<string, string>;
  /** After each saved change, with the stock it changed. */
  onChanged: (changes: StockChange[]) => Promise<void>;
  onRefund: () => void;
}

function statusText(item: ShopReturn): string {
  if (item.status === 'completed' && isOpenReturn(item)) return 'Check the old item';
  switch (item.status) {
    case 'requested':
      return 'New request';
    case 'approved':
      return item.reason === 'missing' && item.kind === 'refund' ? 'Pay the customer' : 'Accepted';
    case 'collected':
      return 'Pay the customer';
    case 'completed':
      return item.kind === 'refund' ? 'Money given back' : 'Replaced';
    case 'rejected':
      return 'Refused';
    case 'cancelled':
      return 'Cancelled by customer';
  }
}

export const ReturnCard: React.FC<ReturnCardProps> = ({
  item,
  stock,
  people,
  links,
  onChanged,
  onRefund,
}) => {
  const [form, setForm] = useState<'refuse' | 'assign' | 'code' | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [problem, setProblem] = useState('');
  const [photo, setPhoto] = useState<number | null>(null);

  const isRefund = item.kind === 'refund';
  const isPickup = item.fulfillment_type === 'pickup';
  const isMissing = item.reason === 'missing';
  const failed = item.status === 'rejected' || item.status === 'cancelled';
  const isApproved = item.status === 'approved';
  // A missing item is only paid; nobody has to go anywhere.
  const isJob = isApproved && !(isRefund && isMissing);
  const team = people.filter((person) => person.joined);
  const amount = formatRupees(item.amount ?? 0);
  const pictures = item.photos.map((path, index) => ({
    id: path,
    path,
    label: `Photo ${index + 1} from the customer`,
  }));

  /** Resolves to an error message, or null when saved. */
  const save = async (work: () => Promise<StockChange[] | void>): Promise<string | null> => {
    if (savingRef.current) return null;
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    let failure: string | null = null;
    let changes: StockChange[] = [];
    try {
      changes = (await work()) ?? [];
    } catch (error) {
      failure = errorMessage(error);
    }
    await onChanged(changes);
    if (!failure) setForm(null);
    savingRef.current = false;
    setSaving(false);
    return failure;
  };
  const run = async (work: () => Promise<StockChange[] | void>) =>
    setProblem((await save(work)) ?? '');

  const accept = (kind: ReturnKind) =>
    void run(() => decideReturn(item.id, true, kind, message.trim()));
  const collect = (code: string) =>
    save(async () => {
      const wrong = await collectReturn(item.id, code);
      if (wrong) throw new Error(wrong);
    });

  return (
    <article
      aria-label={`Return ${item.return_number}`}
      className="rounded-2xl border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
        <div className="flex min-w-0 gap-3">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              failed
                ? 'border-slate-200 bg-slate-50 text-slate-500'
                : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
            }`}
          >
            {isRefund ? (
              <BadgeIndianRupee className="h-5 w-5" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="break-words text-sm text-slate-600">
              <span className="font-semibold tabular-nums text-slate-900">
                {item.return_number}
              </span>
              {' · '}
              <span className="font-semibold text-slate-900">
                {item.customer_name ?? 'Customer'}
              </span>
              {` · order ${item.order_number}`}
            </p>
            <p className="mt-0.5 text-[13px] text-slate-600">
              <span className={`font-semibold ${failed ? 'text-red-700' : 'text-emerald-700'}`}>
                {statusText(item)}
              </span>
              {` · wants ${isRefund ? 'money back' : 'a new item'} · ${formatTimestamp(
                item.step_times.requested ?? ''
              )}`}
            </p>
          </div>
        </div>
        {isRefund && (
          <p className="text-right">
            <span className="block text-xs text-slate-500">
              {item.status === 'completed'
                ? `${item.refund_number} · ${item.paid_by === 'upi' ? 'UPI' : 'cash'}`
                : 'To give back'}
            </span>
            <span className="text-lg font-bold tabular-nums text-slate-900">{amount}</span>
          </p>
        )}
      </div>

      <div className="grid gap-5 border-t border-slate-100 px-4 py-4 sm:px-5 lg:grid-cols-2">
        <div className="min-w-0">
          <ul aria-label="Items" className="space-y-2.5">
            {item.items.map((line) => (
              <li key={line.order_item_id} className="flex items-center gap-3">
                <ProductThumbnail
                  src={line.variant_id ? stock.get(line.variant_id)?.image : undefined}
                  alt={line.name}
                  size="md"
                />
                <p className="min-w-0 break-words text-sm font-medium text-slate-900">
                  {line.name}
                  <span className="block text-xs font-normal text-slate-600">
                    {line.label && `${line.label} · `}
                    <span className="font-semibold text-slate-900">Qty {line.quantity}</span>
                  </span>
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-600">
            {item.customer_phone && (
              <a
                href={`tel:${item.customer_phone}`}
                className="inline-flex items-center gap-1.5 tabular-nums text-emerald-700 hover:text-emerald-900"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {item.customer_phone}
              </a>
            )}
            <span className="inline-flex min-w-0 items-start gap-1.5">
              {isPickup ? (
                <Store className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 break-words">
                {isPickup ? 'The customer comes to the shop' : (item.address ?? 'No address given')}
              </span>
            </span>
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{reasonOf(item.reason).label}</p>
          {item.note && <p className="mt-0.5 break-words text-sm text-slate-600">“{item.note}”</p>}
          {pictures.length > 0 && (
            <div className="mt-2.5 flex gap-2.5">
              {pictures.map((picture, index) => (
                <button
                  key={picture.id}
                  type="button"
                  aria-label={`Open photo ${index + 1}`}
                  onClick={() => setPhoto(index)}
                  className="group relative h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                >
                  <DocumentImage document={picture} link={links.get(picture.path)} canOpen />
                </button>
              ))}
            </div>
          )}
          {item.message && (
            <p className="mt-2.5 break-words text-[13px] text-slate-600">
              You wrote: “{item.message}”
            </p>
          )}
        </div>
      </div>

      {!failed && (
        <div className="border-t border-slate-100 px-2 py-4 sm:px-5">
          <ReturnProgress
            steps={returnSteps(item)}
            status={item.status}
            kind={item.kind}
            times={item.step_times}
          />
        </div>
      )}

      {isJob && !isPickup && (team.length > 0 || item.staff_id) && (
        <p className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-700 sm:px-5">
          <Bike className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <span>
            {item.staff_name ? (
              <>
                <span className="font-semibold text-slate-900">{item.staff_name}</span>{' '}
                {isRefund ? 'collects it' : 'exchanges it'}
              </>
            ) : (
              'Nobody is sent yet'
            )}
          </span>
          <button
            type="button"
            disabled={saving}
            aria-expanded={form === 'assign'}
            onClick={() => setForm(form === 'assign' ? null : 'assign')}
            className="ml-auto font-semibold text-emerald-700 hover:text-emerald-900"
          >
            {form === 'assign' ? 'Close' : item.staff_id ? 'Change person' : 'Send a deliveryman'}
          </button>
        </p>
      )}
      {form === 'assign' && isJob && (
        <SlideOpen>
          <AssignForm
            title={isRefund ? 'Who collects it?' : 'Who exchanges it?'}
            shopChoice={{ name: 'My shop does it', detail: 'You go yourself' }}
            team={team}
            current={item.staff_id}
            saving={saving}
            onAssign={(staffId) => void run(() => assignReturn(item.id, staffId))}
          />
        </SlideOpen>
      )}
      {form === 'code' && isJob && (
        <SlideOpen>
          <CodeForm
            label="Customer’s 4-digit return code"
            button="Exchanged"
            help="The customer sees the code in My Orders. Ask for it when you give the new item."
            saving={saving}
            onConfirm={collect}
            onBack={() => setForm(null)}
          />
        </SlideOpen>
      )}
      {form === 'refuse' && (item.status === 'requested' || isApproved) && (
        <SlideOpen>
          <form
            className="space-y-3 border-t border-slate-100 bg-slate-50 px-4 py-4 sm:px-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (message.trim())
                void run(() => decideReturn(item.id, false, item.kind, message.trim()));
            }}
          >
            <label className={`${LABEL} max-w-xl`}>
              Why not? The customer will see this.
              <input
                type="text"
                autoFocus
                maxLength={300}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className={`${INPUT} !bg-white font-normal`}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {REFUSE_REASONS.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => setMessage(text)}
                  className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {text}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button type="submit" disabled={saving || !message.trim()} className={RED}>
                {isApproved ? 'Stop this return' : 'Refuse'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setForm(null);
                  setMessage('');
                }}
                className={PLAIN}
              >
                Go back
              </button>
            </div>
          </form>
        </SlideOpen>
      )}

      {isOpenReturn(item) && form !== 'refuse' && form !== 'code' && (
        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 px-4 py-3.5 sm:px-5">
          {item.status === 'requested' && (
            <>
              {!isRefund && !item.can_replace && (
                <p className="w-full text-[13px] font-medium text-amber-800">
                  Not enough in stock to replace it.
                </p>
              )}
              {!isRefund && (
                <button
                  type="button"
                  disabled={saving || !item.can_replace}
                  onClick={() => accept('replace')}
                  className={GREEN}
                >
                  {saving ? 'Saving…' : 'Accept, give a new item'}
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => accept('refund')}
                className={isRefund ? GREEN : PLAIN}
              >
                {isRefund ? (saving ? 'Saving…' : 'Accept') : 'Give money back instead'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setForm('refuse')}
                className={`${PLAIN} hover:border-red-300 hover:text-red-700`}
              >
                Refuse
              </button>
            </>
          )}
          {isApproved && (
            <>
              {isRefund && !isMissing && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void collect('').then((wrong) => setProblem(wrong ?? ''))}
                  className={GREEN}
                >
                  <PackageCheck className="h-4 w-4" aria-hidden="true" />
                  {saving ? 'Saving…' : 'I have the item'}
                </button>
              )}
              {isRefund ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={onRefund}
                  className={isMissing ? GREEN : PLAIN}
                >
                  {isMissing ? `Give ${amount} back` : 'Pay without taking it back'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setForm('code')}
                  className={GREEN}
                >
                  Enter customer’s code
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => setForm('refuse')}
                className={`${PLAIN} hover:border-red-300 hover:text-red-700`}
              >
                Stop
              </button>
            </>
          )}
          {item.status === 'collected' && (
            <button type="button" disabled={saving} onClick={onRefund} className={GREEN}>
              <BadgeIndianRupee className="h-4 w-4" aria-hidden="true" />
              Give {amount} back
            </button>
          )}
          {item.status === 'completed' && (
            <>
              <p className="w-full text-[13px] font-medium text-slate-700">
                {isMissing
                  ? 'Was the missing item still in the shop?'
                  : 'When the old item is in the shop: can it be sold again?'}
              </p>
              <button
                type="button"
                disabled={saving}
                onClick={() => void run(() => settleOldItem(item.id, true))}
                className={PLAIN}
              >
                Yes, back in stock
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void run(() => settleOldItem(item.id, false))}
                className={PLAIN}
              >
                {isMissing ? 'No, lost' : 'No, damaged'}
              </button>
            </>
          )}
        </div>
      )}
      {problem && (
        <p role="alert" className="px-4 pb-4 text-sm font-medium text-red-700 sm:px-5">
          {problem}
        </p>
      )}

      {photo !== null && (
        <PhotoDialog
          documents={pictures}
          index={photo}
          links={links}
          detail={`${item.return_number} · ${item.customer_name ?? 'Customer'}`}
          onShow={setPhoto}
          onClose={() => setPhoto(null)}
        />
      )}
    </article>
  );
};
