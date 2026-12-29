import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';

import { errorMessage } from '../../api';
import { loadSupplierLedger, SupplierAccount } from '../../purchasesApi';
import { formatRupees } from '../../utils/format';
import { formatPhone } from '../../utils/payroll';
import { formatBillDate } from './PurchaseDialog';

/** What the shop bought from each supplier, and what it still owes. */
export const SupplierLedger: React.FC<{ onOpenBills: (supplierName: string) => void }> = ({
  onOpenBills,
}) => {
  const [accounts, setAccounts] = useState<SupplierAccount[] | null>(null);
  const [problem, setProblem] = useState('');
  const refresh = useCallback(
    () =>
      loadSupplierLedger().then(
        (loaded) => {
          setAccounts(loaded);
          setProblem('');
        },
        (error) => setProblem(errorMessage(error))
      ),
    []
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!accounts)
    return problem ? (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
      >
        {problem}
        <button
          type="button"
          onClick={() => void refresh()}
          className="font-semibold underline underline-offset-2"
        >
          Try again
        </button>
      </div>
    ) : (
      <p role="status" className="py-12 text-center text-sm text-slate-600">
        Loading…
      </p>
    );

  return (
    <section
      aria-label="Supplier ledger"
      className="overflow-hidden rounded-lg border border-slate-200 bg-white"
    >
      <div className="border-b border-slate-200 px-4 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">Supplier Ledger</h2>
        <p className="text-xs text-slate-600">
          Every saved purchase is added here. The GST is what you can claim back (input tax credit).
        </p>
      </div>
      {accounts.length === 0 ? (
        <p role="status" className="px-6 py-12 text-center text-sm text-slate-600">
          No suppliers yet. Save your first purchase to add one.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {accounts.map((account) => (
            <li key={account.id}>
              <button
                type="button"
                onClick={() => onOpenBills(account.name)}
                className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-left transition-colors hover:bg-slate-50"
              >
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block break-words text-[13px] font-semibold text-slate-900">
                    {account.name}
                  </span>
                  <span className="block break-words text-[11px] tabular-nums text-slate-500">
                    {[
                      account.phone && formatPhone(account.phone),
                      account.gstin && `GSTIN ${account.gstin}`,
                      `${account.bill_count} ${account.bill_count === 1 ? 'bill' : 'bills'}`,
                      account.last_bill_date && `last on ${formatBillDate(account.last_bill_date)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="flex w-full items-center justify-between gap-x-3 text-[11px] text-slate-500 sm:w-auto sm:gap-5 sm:text-right">
                  <Amount label="Bought" amount={account.total} />
                  <Amount label="GST" amount={account.gst} />
                  <Amount label="To pay" amount={account.due_total} isDue={account.due_total > 0} />
                  <ChevronRight
                    className="hidden h-4 w-4 shrink-0 text-slate-400 sm:block"
                    aria-hidden="true"
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

const Amount: React.FC<{ label: string; amount: number; isDue?: boolean }> = ({
  label,
  amount,
  isDue = false,
}) => (
  <span>
    {label}{' '}
    <span
      className={`block whitespace-nowrap text-xs sm:text-[13px] font-semibold tabular-nums ${
        isDue ? 'text-amber-800' : 'text-slate-900'
      }`}
    >
      {formatRupees(amount)}
    </span>
  </span>
);
