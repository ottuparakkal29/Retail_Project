import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ChevronLeft, ChevronRight } from 'lucide-react';

import { errorMessage } from '../../api';
import {
  CASH_REASONS,
  CashCount,
  CashDay,
  CashMove,
  deleteCashEntry,
  loadCashCounts,
  loadCashDay,
  setCashDay,
} from '../../cashApi';
import { ToastMessage } from '../../types/inventory';
import { formatAmount, formatBillTime } from '../../utils/bill';
import { round } from '../../utils/gst';
import { formatBillDate } from '../purchases/PurchaseDialog';
import { count, PLAIN } from '../team/styles';
import { CashAmountForm } from './CashAmountForm';
import { CashEntryDialog, CashEntryStart } from './CashEntryDialog';
import { CashResult } from './CashResult';

interface CashViewProps {
  shopId: string;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const REASONS: Record<string, string> = { ...CASH_REASONS.in, ...CASH_REASONS.out };
const LINK = 'font-semibold text-[#15803D] underline underline-offset-2 disabled:opacity-50';

function moveTitle({ kind, label }: CashMove): string {
  if (kind === 'refund') return `Refund ${label}`;
  if (kind === 'credit') return `${label} paid credit`;
  return kind === 'expense' ? label : REASONS[label];
}

const sum = (moves: CashMove[]) => round(moves.reduce((total, { amount }) => total + amount, 0));

/** The day before or after a day like 2026-12-28. */
function shiftDay(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

const Row: React.FC<{ label: string; detail?: string; amount: number; sign?: string }> = ({
  label,
  detail,
  amount,
  sign = '',
}) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-slate-600">
      {label}
      {detail && <span className="text-[11px] text-slate-500"> · {detail}</span>}
    </dt>
    <dd className="whitespace-nowrap font-medium text-slate-900">
      {sign}₹{formatAmount(Math.abs(amount))}
    </dd>
  </div>
);

/** The cash that should be in the drawer, and what was counted. */
export const CashView: React.FC<CashViewProps> = ({ shopId, onToast }) => {
  // null for today, so a page left open moves on to the next day.
  const [chosen, setChosen] = useState<string | null>(null);
  const [day, setDay] = useState<CashDay | null>(null);
  const [counts, setCounts] = useState<CashCount[]>([]);
  const [problem, setProblem] = useState('');
  const [editing, setEditing] = useState<'opening' | 'counted' | null>(null);
  const [adding, setAdding] = useState<CashEntryStart | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);

  // Only the newest load may update the screen.
  const loadId = useRef(0);
  const refresh = useCallback(() => {
    const id = ++loadId.current;
    return Promise.all([loadCashDay(chosen), loadCashCounts()]).then(
      ([loadedDay, loadedCounts]) => {
        if (id !== loadId.current) return;
        setDay(loadedDay);
        setCounts(loadedCounts);
        setProblem('');
      },
      (error) => {
        if (id === loadId.current) setProblem(errorMessage(error));
      }
    );
  }, [chosen]);
  useEffect(() => {
    void refresh();
    // Bills made on another device show up when the shop comes back to this page.
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const goTo = (date: string) => {
    setChosen(date === day?.today ? null : date);
    setEditing(null);
    setDeletingId(null);
  };
  const closeEntry = useCallback(() => setAdding(null), []);

  const save = async (kind: 'opening' | 'counted', amount: number | null) => {
    if (!day) return;
    await setCashDay(day.date, kind, amount);
    await refresh();
    setEditing(null);
    onToast({
      type: 'success',
      title: kind === 'opening' ? 'Morning cash saved' : 'Count saved',
      description: amount === null ? 'Carried on from the day before' : `₹${formatAmount(amount)}`,
    });
  };

  /** For buttons outside a form: one at a time, with the problem on top of the page. */
  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      onToast({ type: 'error', title: 'Not saved', description: errorMessage(error) });
    }
    busyRef.current = false;
    setBusy(false);
  };

  const moves = day?.moves ?? [];
  const of = (kind: CashMove['kind']) => moves.filter((move) => move.kind === kind);
  const entries = of('entry');
  const fromOrders = sum(entries.filter((entry) => entry.label === 'orders'));
  const ordersLeft = day ? Math.max(0, round(day.orders - fromOrders)) : 0;
  const isToday = !!day && day.date === day.today;
  // The day on the screen is still the one from before.
  const loading = !!day && day.date !== (chosen ?? day.today);

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Cash Book</h1>
          <p className="text-xs text-slate-600">
            Count your drawer each night and see if the cash matches. UPI is not counted here.
          </p>
        </div>
        {day && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Day before"
              onClick={() => goTo(shiftDay(chosen ?? day.today, -1))}
              className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <input
              type="date"
              aria-label="Day"
              value={chosen ?? day.today}
              max={day.today}
              min="2000-01-01"
              onChange={(e) => {
                const { value } = e.target;
                if (value >= '2000-01-01' && value <= day.today) goTo(value);
              }}
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            />
            <button
              type="button"
              aria-label="Day after"
              disabled={chosen === null}
              onClick={() => goTo(shiftDay(chosen ?? day.today, 1))}
              className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {problem && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          The cash book could not be loaded. {problem}{' '}
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}
      {!day && !problem && (
        <p role="status" className="py-12 text-center text-sm text-slate-600">
          Loading…
        </p>
      )}
      {day && (
        <div
          aria-busy={loading}
          inert={loading}
          className={`grid items-start gap-3.5 transition-opacity lg:grid-cols-[22rem_minmax(0,1fr)] ${
            loading ? 'opacity-50' : ''
          }`}
        >
          <section
            aria-label="Drawer"
            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
          >
            {day.opening === null || day.expected === null ? (
              <div className="p-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  {isToday ? 'Start your cash book' : `Start from ${formatBillDate(day.date)}`}
                </h2>
                <p className="mb-3.5 mt-1 text-[13px] text-slate-600">
                  How much cash was in the drawer {isToday ? 'this' : 'that'} morning, before the
                  first bill? You type this only once. After that each day carries on from the last.
                </p>
                <CashAmountForm
                  key={day.date}
                  label="Morning cash (₹)"
                  button="Start"
                  onSave={(amount) => save('opening', amount)}
                />
              </div>
            ) : (
              <>
                <div className="p-4">
                  {editing === 'opening' ? (
                    <div className="mb-4 border-b border-slate-200 pb-4">
                      <CashAmountForm
                        label="Morning cash (₹)"
                        button="Save Morning Cash"
                        start={day.opening}
                        onSave={(amount) => save('opening', amount)}
                        onCancel={() => setEditing(null)}
                      />
                      {day.opening_is_typed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void run(() => save('opening', null))}
                          className={`mt-2 block text-[13px] ${LINK}`}
                        >
                          Use the cash from the day before
                        </button>
                      )}
                    </div>
                  ) : null}
                  <dl className="space-y-2 text-[13px] tabular-nums">
                    <Row label="Morning cash" amount={day.opening} />
                    <Row
                      label="Cash bills"
                      detail={count(day.bill_count, 'bill')}
                      amount={day.bills}
                      sign="+"
                    />
                    <Row label="Credit paid in cash" amount={sum(of('credit'))} sign="+" />
                    <Row
                      label="Cash in"
                      amount={sum(entries.filter(({ amount }) => amount > 0))}
                      sign="+"
                    />
                    <Row label="Cash refunds" amount={sum(of('refund'))} sign="−" />
                    <Row label="Cash expenses" amount={sum(of('expense'))} sign="−" />
                    <Row
                      label="Cash out"
                      amount={sum(entries.filter(({ amount }) => amount < 0))}
                      sign="−"
                    />
                  </dl>
                  {editing !== 'opening' && (
                    <button
                      type="button"
                      onClick={() => setEditing('opening')}
                      className={`mt-3 text-xs ${LINK}`}
                    >
                      Change morning cash
                    </button>
                  )}
                </div>
                <div className="border-y border-slate-200 bg-[#F0FDF4] px-4 py-3">
                  <p className="text-xs font-semibold text-[#15803D]">Should be in the drawer</p>
                  <p className="font-display text-2xl font-bold tabular-nums text-[#15803D]">
                    {day.expected < 0 && '−'}₹{formatAmount(Math.abs(day.expected))}
                  </p>
                  {day.expected < 0 && (
                    <p className="mt-1 text-xs text-red-700">
                      More cash went out than there was. Check the morning cash and the entries.
                    </p>
                  )}
                </div>
                <div className="p-4">
                  {day.counted === null || editing === 'counted' ? (
                    <CashAmountForm
                      key={day.date}
                      label="Cash you counted (₹)"
                      button="Save Count"
                      onSave={(amount) => save('counted', amount)}
                      onCancel={editing === 'counted' ? () => setEditing(null) : undefined}
                    />
                  ) : (
                    <div role="status">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold tabular-nums text-slate-900">
                          You counted ₹{formatAmount(day.counted)}
                        </p>
                        <CashResult expected={day.expected} counted={day.counted} />
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-slate-500">
                        {formatBillTime(day.counted_at!)}
                      </p>
                      {day.changed_after_count && (
                        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          Something was added after you counted. If the cash in the drawer changed,
                          count it again.
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditing('counted')}
                        className={`mt-3 text-xs ${LINK}`}
                      >
                        Count again
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>

          <div className="min-w-0 space-y-3.5">
            <section
              aria-label="Cash in and out"
              className="overflow-hidden rounded-lg border border-slate-200 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
                <h2 className="text-sm font-semibold text-slate-900">Cash In and Out</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAdding({ direction: 'in' })}
                    className={PLAIN}
                  >
                    <ArrowDownToLine className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                    Cash In
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdding({ direction: 'out' })}
                    className={PLAIN}
                  >
                    <ArrowUpFromLine className="h-4 w-4 text-red-700" aria-hidden="true" />
                    Cash Out
                  </button>
                </div>
              </div>
              {ordersLeft > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-3">
                  <p className="min-w-0 flex-1 basis-56 text-[13px] tabular-nums text-amber-900">
                    {count(day.order_count, 'online order')} paid ₹{formatAmount(day.orders)} on
                    delivery. Add the cash when it is in your drawer.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setAdding({ direction: 'in', reason: 'orders', amount: ordersLeft })
                    }
                    className="text-[13px] font-semibold text-amber-900 underline underline-offset-2"
                  >
                    Add to drawer
                  </button>
                </div>
              )}
              {moves.length === 0 ? (
                <p role="status" className="px-6 py-10 text-center text-sm text-slate-600">
                  Nothing here yet. Refunds, credit payments and cash expenses show here by
                  themselves.
                </p>
              ) : (
                <ul aria-label="Cash moves" className="divide-y divide-slate-200">
                  {moves.map((move) => (
                    <li key={move.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="break-words text-[13px] font-semibold text-slate-900">
                          {moveTitle(move)}
                        </p>
                        <p className="mt-0.5 break-words text-[11px] tabular-nums text-slate-500">
                          {move.kind === 'expense' ? 'Expense' : formatBillTime(move.saved_at)}
                          {move.note && ` · ${move.note}`}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-sm font-semibold tabular-nums ${
                            move.amount < 0 ? 'text-slate-900' : 'text-[#15803D]'
                          }`}
                        >
                          {move.amount < 0 ? '−' : '+'}₹{formatAmount(Math.abs(move.amount))}
                        </p>
                        {move.kind === 'entry' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (deletingId !== move.id) return setDeletingId(move.id);
                              setDeletingId(null);
                              void run(async () => {
                                await deleteCashEntry(move.id);
                                await refresh();
                                onToast({
                                  type: 'success',
                                  title: 'Entry deleted',
                                  description: moveTitle(move),
                                });
                              });
                            }}
                            onBlur={() => setDeletingId(null)}
                            className={`text-xs font-medium underline underline-offset-2 ${
                              deletingId === move.id ? 'text-red-700' : 'text-slate-500'
                            }`}
                          >
                            {deletingId === move.id ? 'Yes, delete it' : 'Delete'}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {counts.length > 0 && (
              <section
                aria-label="Counted days"
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <h2 className="border-b border-slate-200 p-4 text-sm font-semibold text-slate-900">
                  Counted Days
                </h2>
                <ul className="divide-y divide-slate-200">
                  {counts.map(({ cash_date, expected, counted }) => (
                    <li key={cash_date}>
                      <button
                        type="button"
                        onClick={() => goTo(cash_date)}
                        className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                      >
                        <span className="text-[13px] font-semibold tabular-nums text-slate-900">
                          {formatBillDate(cash_date)}
                        </span>
                        <span className="flex items-center gap-2.5">
                          <CashResult expected={expected} counted={counted} />
                          <span className="text-sm font-semibold tabular-nums text-slate-900">
                            ₹{formatAmount(counted)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
      {day && adding && (
        <CashEntryDialog
          shopId={shopId}
          date={day.date}
          start={adding}
          onClose={closeEntry}
          onSaved={(reason, amount) => {
            onToast({
              type: 'success',
              title: adding.direction === 'in' ? 'Cash in saved' : 'Cash out saved',
              description: `${reason} · ₹${formatAmount(amount)}`,
            });
            void refresh();
          }}
        />
      )}
    </div>
  );
};
