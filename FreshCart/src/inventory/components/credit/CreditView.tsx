import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, NotebookPen, Search } from 'lucide-react';

import { errorMessage } from '../../api';
import { CreditCustomer, loadCreditCustomers } from '../../creditApi';
import { ToastMessage } from '../../types/inventory';
import { formatAmount } from '../../utils/bill';
import { round } from '../../utils/gst';
import { count, GREEN } from '../team/styles';
import { CreditDialog } from './CreditDialog';
import { OldBalanceDialog } from './OldBalanceDialog';

interface CreditViewProps {
  shopId: string;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

/** Who bought on credit and still has to pay. */
export const CreditView: React.FC<CreditViewProps> = ({ shopId, onToast }) => {
  // null until they have loaded.
  const [customers, setCustomers] = useState<CreditCustomer[] | null>(null);
  const [problem, setProblem] = useState('');
  const [searchText, setSearchText] = useState('');
  const [openPhone, setOpenPhone] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Only the newest load may update the screen.
  const loadId = useRef(0);
  const refresh = useCallback(() => {
    const id = ++loadId.current;
    return loadCreditCustomers().then(
      (loaded) => {
        if (id !== loadId.current) return;
        setCustomers(loaded);
        setProblem('');
      },
      (error) => {
        if (id === loadId.current) setProblem(errorMessage(error));
      }
    );
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const all = customers ?? [];
  const owing = all.filter((customer) => customer.owed > 0);
  const total = round(owing.reduce((sum, customer) => sum + customer.owed, 0));
  const search = searchText.trim().toLowerCase();
  const shown = all.filter(
    (customer) =>
      customer.name.toLowerCase().includes(search) ||
      (/\d/.test(search) && customer.phone.includes(search.replace(/\D/g, '')))
  );
  const opened = all.find((customer) => customer.phone === openPhone);
  const closeCustomer = useCallback(() => setOpenPhone(null), []);
  const closeAdding = useCallback(() => setAdding(false), []);
  const handleSaved = (title: string, description: string) =>
    onToast({ type: 'success', title, description });

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Customer Credit</h1>
          <p className="text-xs text-slate-600">
            Who still has to pay you. Choose Pay Later in Billing to sell on credit.
          </p>
        </div>
        <button type="button" onClick={() => setAdding(true)} className={GREEN}>
          <NotebookPen className="h-4 w-4" aria-hidden="true" />
          Add Old Balance
        </button>
      </div>
      {problem && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          Customer credit could not be loaded. {problem}{' '}
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}
      <section
        aria-label="Customers with credit"
        className="overflow-hidden rounded-lg border border-slate-200 bg-white"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 p-4">
          <div>
            <p className="text-xs font-medium text-slate-600">Customers owe you</p>
            <p className="mt-0.5 font-display text-2xl font-bold tabular-nums text-slate-900">
              {customers ? `₹${formatAmount(total)}` : '–'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {customers && count(owing.length, 'customer')}
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              aria-label="Search customers"
              placeholder="Search name or phone"
              className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#15803D] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
            />
          </div>
        </div>
        {shown.length === 0 ? (
          <p role="status" className="px-6 py-12 text-center text-sm text-slate-600">
            {!customers
              ? problem
                ? 'Nothing to show yet.'
                : 'Loading…'
              : search
                ? 'No customer matches this search.'
                : 'Nobody owes you anything.'}
          </p>
        ) : (
          <ul aria-label="Customers" className="divide-y divide-slate-200">
            {shown.map((customer) => {
              const { phone, name, owed, limit, owedSince, lastPaymentAt } = customer;
              return (
                <li key={phone}>
                  <button
                    type="button"
                    onClick={() => setOpenPhone(phone)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="break-words text-sm font-semibold text-slate-900">
                          {name}
                        </span>
                        {limit !== null && owed > limit && (
                          <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                            Over limit
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-xs tabular-nums text-slate-500">
                        {phone}
                        {owed > 0 && owedSince
                          ? ` · since ${formatDay(owedSince)}`
                          : lastPaymentAt && ` · last paid ${formatDay(lastPaymentAt)}`}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {owed > 0 ? (
                        <span className="font-display text-base font-bold tabular-nums text-slate-900">
                          ₹{formatAmount(owed)}
                        </span>
                      ) : (
                        <span className="text-[13px] font-semibold text-[#15803D]">All paid</span>
                      )}
                      <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {opened && (
        <CreditDialog
          key={opened.phone}
          shopId={shopId}
          customer={opened}
          onClose={closeCustomer}
          onChanged={refresh}
          onSaved={handleSaved}
        />
      )}
      {adding && (
        <OldBalanceDialog
          onClose={closeAdding}
          onSaved={(name, amount) => {
            handleSaved('Old balance saved', `${name} owes ₹${formatAmount(amount)}`);
            void refresh();
          }}
        />
      )}
    </div>
  );
};
