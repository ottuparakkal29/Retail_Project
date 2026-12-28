import { ChevronRight, Search, X } from 'lucide-react';

import { formatRupees } from '../utils/format';
import { formatDate, formatTime, itemsSummary, paymentLabel, signOf } from './analytics';
import { avatarFor, formatINR } from './formatters';
import type { PeriodInterval, Transaction, TransactionFilter, TransactionGroup } from './types';

interface TransactionHistoryProps {
  interval: PeriodInterval;
  /** Nothing in the period at all, whatever the filter. */
  isEmpty: boolean;
  groups: TransactionGroup[];
  filter: TransactionFilter;
  searchQuery: string;
  onFilterChange: (filter: TransactionFilter) => void;
  onSearchChange: (query: string) => void;
  onSelectTransaction: (transaction: Transaction) => void;
}

const FILTER_OPTIONS: { value: TransactionFilter; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Online', label: 'UPI / Online' },
  { value: 'Cash', label: 'Cash' },
  { value: 'Completed', label: 'Completed' },
];

export function TransactionHistory({
  interval,
  isEmpty,
  groups,
  filter,
  searchQuery,
  onFilterChange,
  onSearchChange,
  onSelectTransaction,
}: TransactionHistoryProps) {
  const totalVisibleCount = groups.reduce((sum, g) => sum + g.transactions.length, 0);
  const groupedBy = { daily: 'day', monthly: 'month', yearly: 'year' }[interval];

  return (
    <section
      id="transactions"
      aria-labelledby="transactions-heading"
      className="scroll-mt-24 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF]"
    >
      {/* Feed Header & Controls */}
      <div className="rounded-t-xl border-b border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2
              id="transactions-heading"
              className="font-display text-lg font-semibold tracking-tight text-[#1C1917]"
            >
              Transaction History
            </h2>
            <p className="mt-1 text-sm text-[#57534E]">
              Grouped by {groupedBy} <span aria-hidden="true">·</span>{' '}
              <span className="tabular-nums">
                {totalVisibleCount} {totalVisibleCount === 1 ? 'transaction' : 'transactions'}
              </span>
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {/* Search Input */}
            <div className="relative w-full sm:w-[260px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search buyer, order ID, item"
                aria-label="Search transactions"
                className="min-h-[40px] w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAF9] pl-9 pr-8 text-sm text-[#1C1917] placeholder:text-[#78716C] transition-colors focus:border-[#15803D] focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#15803D]/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#78716C] hover:text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Interactive Filter Buttons */}
            <div
              role="group"
              aria-label="Filter transactions"
              className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F5F5F4] p-1 sm:shrink-0"
            >
              {FILTER_OPTIONS.map((opt) => {
                const isActive = filter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onFilterChange(opt.value)}
                    aria-pressed={isActive}
                    className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] ${
                      isActive ? 'bg-[#15803D] text-white' : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Grouped Transaction Feed */}
      {groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-b-xl px-6 py-16 text-center">
          <p className="font-display text-base font-semibold text-[#1C1917]">
            {isEmpty ? 'No transactions yet' : 'No matching transactions'}
          </p>
          <p className="mt-1 max-w-sm text-sm text-[#57534E]">
            {isEmpty
              ? 'Shop bills and online orders from this period appear here.'
              : 'Try clearing your search or switching to a different payment filter.'}
          </p>
          {!isEmpty && (
            <button
              type="button"
              onClick={() => {
                onFilterChange('All');
                onSearchChange('');
              }}
              className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#15803D] transition-colors hover:bg-[#F0FDF4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#E5E7EB]">
          {groups.map((group, groupIndex) => {
            const isLastGroup = groupIndex === groups.length - 1;
            return (
              <div key={group.key} className={isLastGroup ? 'rounded-b-xl' : ''}>
                {/* Google Pay-Style Mint Mist Group Header */}
                <div className="sticky top-14 z-10 lg:top-16 flex flex-wrap items-center justify-between gap-2 border-b border-[#DCFCE7] bg-[#F0FDF4] px-5 py-3 sm:px-6">
                  <h3 className="font-display text-sm font-semibold text-[#14532D]">
                    {group.label}
                  </h3>
                  <div className="inline-flex items-center gap-2 rounded-full bg-[#DCFCE7]/80 px-3 py-1 text-xs font-medium text-[#14532D] tabular-nums">
                    <span>
                      {group.transactions.length}{' '}
                      {group.transactions.length === 1 ? 'transaction' : 'transactions'}
                    </span>
                    <span aria-hidden="true" className="text-[#15803D]/50">
                      ·
                    </span>
                    <span className="font-bold">{formatINR(group.totalAmount)}</span>
                  </div>
                </div>

                {/* Clean Transaction Rows */}
                <ul
                  className={`divide-y divide-[#F3F4F6] ${isLastGroup ? 'overflow-hidden rounded-b-xl' : ''}`}
                >
                  {group.transactions.map((txn) => {
                    const isCompleted = txn.status === 'Completed';
                    const isCancelled = txn.status === 'Cancelled';
                    const avatar = avatarFor(txn.customerName);
                    const isPending = txn.status === 'Pending';
                    const isRefund = signOf(txn) < 0;

                    return (
                      <li key={txn.id}>
                        <button
                          type="button"
                          onClick={() => onSelectTransaction(txn)}
                          className="group flex w-full items-center gap-3.5 px-5 py-4 text-left transition-colors duration-150 hover:bg-[#FAFAF9] focus-visible:bg-[#F0FDF4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#15803D] sm:gap-4 sm:px-6"
                        >
                          {/* Pastel Circular Initials Avatar */}
                          <div
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-sm font-semibold"
                            style={{
                              backgroundColor: avatar.background,
                              color: avatar.color,
                            }}
                            aria-hidden="true"
                          >
                            {avatar.initials}
                          </div>

                          {/* Customer & Items Details */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-display text-[15px] font-semibold text-[#1C1917] group-hover:text-[#15803D] transition-colors">
                                {txn.customerName}
                              </span>
                              {txn.channel !== 'Shop bill' && (
                                <span
                                  className={`shrink-0 text-xs font-medium ${isRefund ? 'text-[#B91C1C]' : 'hidden text-[#78716C] sm:inline'}`}
                                >
                                  · {txn.channel}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-sm text-[#57534E]">
                              {itemsSummary(txn)}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#78716C] tabular-nums">
                              <span>
                                {interval === 'daily'
                                  ? formatTime(txn.date)
                                  : `${formatDate(txn.date)}, ${formatTime(txn.date)}`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#57534E]">
                                {paymentLabel(txn)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  isCompleted
                                    ? 'text-[#15803D] font-medium'
                                    : isPending
                                      ? 'text-[#B45309] font-medium'
                                      : 'text-[#B91C1C] font-medium'
                                }
                              >
                                {txn.status}
                              </span>
                            </div>
                          </div>

                          {/* Right-Aligned Amount & Affordance */}
                          <div className="flex shrink-0 items-center gap-2.5 pl-2">
                            <div className="text-right tabular-nums">
                              <div
                                className={`font-display text-[15px] font-bold sm:text-base ${
                                  isRefund
                                    ? 'text-[#B91C1C]'
                                    : isCompleted
                                      ? 'text-[#15803D]'
                                      : isCancelled
                                        ? 'text-[#78716C] line-through'
                                        : 'text-[#B45309]'
                                }`}
                              >
                                {isCancelled ? '' : isRefund ? '-' : '+'}
                                {formatRupees(txn.totalAmount)}
                              </div>
                              <div className="mt-0.5 hidden font-mono text-[11px] text-[#78716C] sm:block">
                                {txn.reference}
                              </div>
                            </div>
                            <ChevronRight
                              className="h-4 w-4 text-[#A8A29E] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#15803D]"
                              aria-hidden="true"
                            />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
