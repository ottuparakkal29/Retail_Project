import React, { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage } from '../../api';
import { Expense, EXPENSE_PAYMENTS, loadExpenses } from '../../expensesApi';
import { ToastMessage } from '../../types/inventory';
import { formatAmount } from '../../utils/bill';
import { byCategory, expensesIn, monthLabel, monthOf, sumExpenses } from '../../utils/expense';
import { formatRupees } from '../../utils/format';
import { formatBillDate } from '../purchases/PurchaseDialog';
import { today } from '../purchases/draft';
import { ExpenseDialog } from './ExpenseDialog';
import { ExpenseForm } from './ExpenseForm';

interface ExpensesViewProps {
  shopId: string;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
  onOpenAnalytics: () => void;
}

/** What running the shop costs, apart from the items it sells. */
export const ExpensesView: React.FC<ExpensesViewProps> = ({ shopId, onToast, onOpenAnalytics }) => {
  // null until they have loaded.
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [problem, setProblem] = useState('');
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // A new number gives an empty form, or one filled in from an earlier expense.
  const [form, setForm] = useState<{ version: number; start?: Omit<Expense, 'id'> }>({
    version: 0,
  });
  const formRef = useRef<HTMLElement>(null);

  // Only the newest load may update the screen.
  const loadId = useRef(0);
  const refresh = useCallback(() => {
    const id = ++loadId.current;
    return loadExpenses(shopId).then(
      (loaded) => {
        if (id !== loadId.current) return;
        setExpenses(loaded);
        setProblem('');
      },
      (error) => {
        if (id === loadId.current) setProblem(errorMessage(error));
      }
    );
  }, [shopId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const thisMonth = monthOf(new Date());
  const month = chosenMonth ?? thisMonth;
  const all = expenses ?? [];
  const months = [
    ...new Set([thisMonth, month, ...all.map((expense) => expense.expense_date.slice(0, 7))]),
  ].sort((a, b) => (a < b ? 1 : -1));
  const shown = expensesIn(all, month);
  const total = sumExpenses(shown);
  const opened = all.find((expense) => expense.id === openId);
  const close = useCallback(() => setOpenId(null), []);

  const handleSaved = (title: string, expense: Expense) => {
    onToast({
      type: 'success',
      title,
      description: `${expense.category} · ${formatRupees(expense.amount_rupees)}`,
    });
    // So that it is on the screen.
    setChosenMonth(expense.expense_date.slice(0, 7));
    void refresh();
  };

  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Expenses</h1>
        <p className="text-xs text-slate-600">
          Rent, salary, electricity and other costs. Items you buy to sell go in Purchases, not
          here.
        </p>
      </div>
      {problem && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          Your expenses could not be loaded. {problem}{' '}
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}
      <div className="grid items-start gap-3.5 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <section
          ref={formRef}
          aria-label="Add an expense"
          className="scroll-mt-20 rounded-lg border border-slate-200 bg-white p-4"
        >
          <h2 className="mb-3.5 text-sm font-semibold text-slate-900">Add an Expense</h2>
          <ExpenseForm
            key={form.version}
            shopId={shopId}
            start={form.start}
            onSaved={(expense) => {
              setForm(({ version }) => ({ version: version + 1 }));
              handleSaved('Expense saved', expense);
            }}
          />
        </section>

        <section
          aria-label="Expense list"
          className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white"
        >
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 p-4">
            <div>
              <p className="text-xs font-medium text-slate-600">Spent in {monthLabel(month)}</p>
              <p className="mt-0.5 font-display text-2xl font-bold tabular-nums text-slate-900">
                {expenses ? `₹${formatAmount(total)}` : '–'}
              </p>
            </div>
            <select
              aria-label="Month"
              value={month}
              onChange={(e) => setChosenMonth(e.target.value)}
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            >
              {months.map((value) => (
                <option key={value} value={value}>
                  {monthLabel(value)}
                </option>
              ))}
            </select>
          </div>
          {shown.length === 0 ? (
            <p role="status" className="px-6 py-12 text-center text-sm text-slate-600">
              {expenses
                ? `No expenses in ${monthLabel(month)}.`
                : problem
                  ? 'Nothing to show yet.'
                  : 'Loading…'}
            </p>
          ) : (
            <>
              <ul
                aria-label="By category"
                className="flex flex-wrap gap-x-5 gap-y-1.5 border-b border-slate-200 bg-slate-50/60 px-4 py-3 text-[13px] text-slate-600"
              >
                {byCategory(shown).map(({ category, amount }) => (
                  <li key={category}>
                    {category}{' '}
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatRupees(amount)}
                    </span>
                  </li>
                ))}
              </ul>
              <ul aria-label="Expenses" className="divide-y divide-slate-200">
                {shown.map((expense) => (
                  <li key={expense.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(expense.id)}
                      className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                    >
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-slate-900">
                          {expense.category}
                        </span>
                        <span className="mt-0.5 block break-words text-[11px] tabular-nums text-slate-500">
                          {formatBillDate(expense.expense_date)} ·{' '}
                          {EXPENSE_PAYMENTS[expense.payment_method]}
                          {expense.note && ` · ${expense.note}`}
                        </span>
                      </span>
                      <span className="shrink-0 font-display text-base font-bold tabular-nums text-slate-900">
                        ₹{formatAmount(expense.amount_rupees)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            See your profit after these costs in{' '}
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="font-semibold text-[#15803D] underline underline-offset-2"
            >
              Analytics, under Real Profit
            </button>
            .
          </p>
        </section>
      </div>
      {opened && (
        <ExpenseDialog
          key={opened.id}
          shopId={shopId}
          expense={opened}
          onClose={close}
          onSaved={(expense) => handleSaved('Expense changed', expense)}
          onDeleted={(expense) => {
            setExpenses(all.filter((other) => other.id !== expense.id));
            onToast({ type: 'success', title: 'Expense deleted', description: expense.category });
            void refresh();
          }}
          onAddAgain={({ category, amount_rupees, payment_method, note }) => {
            setForm(({ version }) => ({
              version: version + 1,
              start: { category, amount_rupees, payment_method, note, expense_date: today() },
            }));
            formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      )}
    </div>
  );
};
