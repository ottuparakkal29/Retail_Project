import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { watchOrders } from '@/lib/orders';

import { errorMessage, loadGstin } from '../api';
import { Expense, loadExpenses } from '../expensesApi';
import type { HsnCode, Product, ProductVariant, ToastMessage } from '../types/inventory';
import { buildAnalytics, groupTransactions } from './analytics';
import { loadTransactions } from './api';
import { buildProfitReport } from './buildProfitReport';
import { exportToExcel } from './exportExcel';
import { GstReport } from './GstReport';
import { KpiSummaryGrid } from './KpiSummaryGrid';
import { ProfitReport } from './ProfitReport';
import { RealProfit } from './RealProfit';
import { ReceiptDrawer } from './ReceiptDrawer';
import { TopNav } from './TopNav';
import { TopSellingLineChart } from './TopSellingLineChart';
import { TransactionHistory } from './TransactionHistory';
import type { PeriodInterval, Transaction, TransactionFilter } from './types';

// Shop bills have no live updates of their own, so they show up at the next check.
const POLL_MS = 60000;

const INTERVAL_OPTIONS: { value: PeriodInterval; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

interface AnalyticsViewProps {
  shopId: string;
  shopName: string;
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  onOpenInventory: () => void;
  onOpenExpenses: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  shopId,
  shopName,
  products,
  variants,
  hsnCodes,
  onOpenInventory,
  onOpenExpenses,
  onToast,
}) => {
  // null until they have loaded.
  const [loaded, setLoaded] = useState<{
    transactions: Transaction[];
    expenses: Expense[];
    at: Date;
  } | null>(null);
  const [problem, setProblem] = useState('');
  const [interval, setInterval] = useState<PeriodInterval>('daily');
  const [filter, setFilter] = useState<TransactionFilter>('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Transaction | null>(null);

  const [gstin, setGstin] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadGstin().then(
      (number) => {
        if (!cancelled) setGstin(number);
      },
      () => {
        // Receipts still open, without the number.
      }
    );
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  // Only the newest load may update the screen.
  const loadId = useRef(0);
  const load = useCallback(async () => {
    const id = ++loadId.current;
    try {
      const [transactions, expenses] = await Promise.all([
        loadTransactions(shopId),
        loadExpenses(shopId),
      ]);
      if (id !== loadId.current) return;
      setLoaded({ transactions, expenses, at: new Date() });
      setProblem('');
    } catch (error) {
      // Figures that already loaded stay on screen; the next check tries again.
      if (id === loadId.current) setProblem(errorMessage(error));
    }
  }, [shopId]);

  useEffect(() => {
    void load();
    return watchOrders('business_id', shopId, load, POLL_MS);
  }, [shopId, load]);

  const analytics = useMemo(
    () => loaded && buildAnalytics(loaded.transactions, interval, products, variants, loaded.at),
    [loaded, interval, products, variants]
  );
  const profit = useMemo(
    () => analytics && buildProfitReport(analytics.transactions, products, variants),
    [analytics, products, variants]
  );
  const groups = useMemo(
    () =>
      loaded && analytics
        ? groupTransactions(analytics.transactions, interval, filter, search, loaded.at)
        : [],
    [loaded, analytics, interval, filter, search]
  );

  const handleExport = () => {
    if (!analytics || !profit) return;
    try {
      const filename = exportToExcel(analytics, groups, profit);
      onToast({ type: 'success', title: 'Excel file downloaded', description: filename });
    } catch (error) {
      onToast({ type: 'error', title: 'Export failed', description: errorMessage(error) });
    }
  };

  const closeReceipt = useCallback(() => setSelected(null), []);

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-[#1C1917]">
      <TopNav canExport={!!analytics} onExport={handleExport} />

      <main className="mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <section
          id="overview"
          className="scroll-mt-24 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#1C1917] sm:text-[30px] sm:leading-tight [text-wrap:balance]">
              Sales &amp; Order Analytics
            </h1>
            <p className="mt-1.5 text-sm text-[#57534E] sm:text-[15px]">
              Track revenue trends, top-performing items, and itemized settlements
            </p>
          </div>

          <div
            role="group"
            aria-label="Analytics period"
            className="inline-flex self-start rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-1 sm:self-auto"
          >
            {INTERVAL_OPTIONS.map((option) => {
              const isActive = interval === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setInterval(option.value)}
                  className={`min-h-[38px] rounded-lg px-4 py-1.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] ${
                    isActive
                      ? 'bg-[#15803D] text-white'
                      : 'text-[#57534E] hover:bg-[#F5F5F4] hover:text-[#1C1917]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        {problem && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-5 py-3 text-sm text-[#991B1B]"
          >
            <span>
              {loaded ? 'These figures may be out of date.' : 'Your sales could not be loaded.'}{' '}
              {problem}
            </span>
            <button type="button" onClick={load} className="font-semibold underline">
              Try again
            </button>
          </div>
        )}

        {!analytics && !problem && (
          <p role="status" className="py-24 text-center text-sm text-[#57534E]">
            Loading your sales…
          </p>
        )}

        {loaded && analytics && profit && (
          <>
            <div className="mt-7">
              <KpiSummaryGrid metrics={analytics.metrics} topSeller={analytics.topSelling[0]} />
            </div>

            <div className="mt-6">
              <ProfitReport
                report={profit}
                periodLabel={analytics.periodLabel}
                onOpenInventory={onOpenInventory}
              />
            </div>

            <div className="mt-6">
              <RealProfit
                transactions={loaded.transactions}
                expenses={loaded.expenses}
                products={products}
                variants={variants}
                shopName={shopName}
                onOpenExpenses={onOpenExpenses}
                onOpenInventory={onOpenInventory}
                onToast={onToast}
              />
            </div>

            <div className="mt-6">
              <TopSellingLineChart
                interval={interval}
                periodLabel={analytics.periodLabel}
                salesHistory={analytics.salesHistory}
                series={analytics.topSelling}
              />
            </div>

            <div className="mt-6">
              <TransactionHistory
                interval={interval}
                isEmpty={analytics.transactions.length === 0}
                groups={groups}
                filter={filter}
                searchQuery={search}
                onFilterChange={setFilter}
                onSearchChange={setSearch}
                onSelectTransaction={setSelected}
              />
            </div>

            <div className="mt-6">
              <GstReport
                transactions={loaded.transactions}
                hsnCodes={hsnCodes}
                shopName={shopName}
                gstin={gstin}
                onToast={onToast}
              />
            </div>

            <footer className="mt-10 flex flex-col gap-1 border-t border-[#E5E7EB] pt-5 text-xs text-[#78716C] sm:flex-row sm:items-center sm:justify-between">
              <span>FreshCart Shop Analytics</span>
              <span>
                Shop bills and online orders in Indian Rupees (₹) · Pending orders are counted,
                cancelled ones are not
              </span>
            </footer>
          </>
        )}
      </main>

      {selected && (
        <ReceiptDrawer
          transaction={selected}
          shopName={shopName}
          gstin={gstin}
          onClose={closeReceipt}
        />
      )}
    </div>
  );
};
