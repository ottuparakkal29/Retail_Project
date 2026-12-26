import React, { useMemo, useState } from 'react';
import { Check, Download, Printer, Search } from 'lucide-react';
import {
  InventoryTransaction,
  PrintableLabelItem,
  Product,
  ProductVariant,
  TransactionReason,
} from '../types/inventory';
import { formatTimestamp, triggerFileDownload } from '../utils/format';
import { BarcodeLabel } from './BarcodeLabel';
import { ReasonLabel } from './StockStatusLabel';

interface AuditAndLabelsViewProps {
  products: Product[];
  variants: ProductVariant[];
  transactions: InventoryTransaction[];
  onOpenPrintModal: (items: PrintableLabelItem[]) => void;
}

type SubView = 'audit' | 'labels';

const REASONS: ('ALL' | TransactionReason)[] = [
  'ALL',
  'SALE',
  'RESTOCK',
  'ADJUSTMENT',
  'RETURN',
  'DAMAGE',
];

export const AuditAndLabelsView: React.FC<AuditAndLabelsViewProps> = ({
  products,
  variants,
  transactions,
  onOpenPrintModal,
}) => {
  const [subView, setSubView] = useState<SubView>('audit');
  const [auditSearch, setAuditSearch] = useState('');
  const [reasonFilter, setReasonFilter] = useState<'ALL' | TransactionReason>('ALL');

  const [labelSearch, setLabelSearch] = useState('');
  const [labelCategory, setLabelCategory] = useState<string>('ALL');
  const [selectedVariantIds, setSelectedVariantIds] = useState<Set<string>>(new Set());

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category))].sort(),
    [products]
  );

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const filteredTransactions = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      const reasonOk = reasonFilter === 'ALL' || tx.reason === reasonFilter;
      const textOk =
        !q ||
        tx.product_name.toLowerCase().includes(q) ||
        tx.variant_label.toLowerCase().includes(q);
      return reasonOk && textOk;
    });
  }, [transactions, auditSearch, reasonFilter]);

  const filteredLabels = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    return variants
      .map((variant) => ({
        variant,
        product: productById.get(variant.product_id),
      }))
      .filter((entry): entry is { variant: ProductVariant; product: Product } => {
        if (!entry.product) return false;
        const catOk = labelCategory === 'ALL' || entry.product.category === labelCategory;
        const textOk =
          !q ||
          entry.product.name.toLowerCase().includes(q) ||
          entry.variant.label.toLowerCase().includes(q) ||
          entry.variant.sku.toLowerCase().includes(q) ||
          entry.variant.barcode_value.toLowerCase().includes(q);
        return catOk && textOk;
      });
  }, [variants, productById, labelSearch, labelCategory]);

  const handleExportCsv = () => {
    const header = [
      'Transaction ID',
      'Timestamp',
      'Product',
      'Variant',
      'Reason',
      'Previous Stock',
      'Change',
      'New Stock',
    ];
    const rows = filteredTransactions.map((tx) => [
      tx.id,
      tx.created_at,
      `"${tx.product_name.replace(/"/g, '""')}"`,
      `"${tx.variant_label.replace(/"/g, '""')}"`,
      tx.reason,
      String(tx.previous_stock),
      String(tx.change_amount),
      String(tx.new_stock),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    triggerFileDownload(csv, 'freshcart_inventory_audit_log.csv', 'text/csv;charset=utf-8');
  };

  const toggleSelectVariant = (variantId: string) => {
    setSelectedVariantIds((prev) => {
      const next = new Set(prev);
      if (next.has(variantId)) next.delete(variantId);
      else next.add(variantId);
      return next;
    });
  };

  const allVisibleSelected =
    filteredLabels.length > 0 &&
    filteredLabels.every((item) => selectedVariantIds.has(item.variant.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedVariantIds((prev) => {
        const next = new Set(prev);
        for (const item of filteredLabels) next.delete(item.variant.id);
        return next;
      });
    } else {
      setSelectedVariantIds((prev) => {
        const next = new Set(prev);
        for (const item of filteredLabels) next.add(item.variant.id);
        return next;
      });
    }
  };

  const handlePrintSelected = () => {
    const items: PrintableLabelItem[] = variants
      .filter((v) => selectedVariantIds.has(v.id))
      .map((v) => ({
        productName: productById.get(v.product_id)?.name ?? 'Product',
        variant: v,
      }));
    if (items.length > 0) {
      onOpenPrintModal(items);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Audit Log &amp; Printable Labels
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review every immutable stock movement or batch-print 2 × 1 inch thermal barcode stickers.
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-1"
          role="tablist"
          aria-label="Audit and labels sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'audit'}
            onClick={() => setSubView('audit')}
            className={`rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              subView === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Log ({transactions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'labels'}
            onClick={() => setSubView('labels')}
            className={`rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              subView === 'labels'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Printable Labels ({variants.length})
          </button>
        </div>
      </div>

      {subView === 'audit' ? (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search by product or variant…"
                className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5 overflow-x-auto max-w-full"
                role="group"
                aria-label="Filter by reason"
              >
                {REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReasonFilter(r)}
                    className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      reasonFilter === r
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r === 'ALL' ? 'All' : r.charAt(0) + r.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredTransactions.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            {filteredTransactions.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-slate-900">No transactions match</p>
                <p className="mt-1 text-xs text-slate-600">
                  Clear your search or filter, or run a scan in Scanner &amp; POS to record new activity.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 pl-5 pr-4">Timestamp</th>
                      <th className="py-3 px-4">Product &amp; Variant</th>
                      <th className="py-3 px-4">Reason</th>
                      <th className="py-3 px-4 text-right">Previous</th>
                      <th className="py-3 px-4 text-right">Change</th>
                      <th className="py-3 pl-4 pr-5 text-right">New Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredTransactions.map((tx) => {
                      const isPositive = tx.change_amount > 0;
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 pl-5 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatTimestamp(tx.created_at)}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="font-medium text-slate-900">{tx.product_name}</span>
                            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                            <span className="text-xs text-slate-600">{tx.variant_label}</span>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <ReasonLabel reason={tx.reason} />
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {tx.previous_stock}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                              isPositive ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {isPositive ? `+${tx.change_amount}` : tx.change_amount}
                          </td>
                          <td className="py-2.5 pl-4 pr-5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {tx.new_stock}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={labelSearch}
                  onChange={(e) => setLabelSearch(e.target.value)}
                  placeholder="Filter labels by product, SKU, or barcode…"
                  className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
                />
              </div>

              <select
                value={labelCategory}
                onChange={(e) => setLabelCategory(e.target.value)}
                aria-label="Filter labels by category"
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
              >
                <option value="ALL">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                disabled={filteredLabels.length === 0}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {allVisibleSelected ? 'Clear Visible' : 'Select All Visible'}
              </button>
              <button
                type="button"
                onClick={handlePrintSelected}
                disabled={selectedVariantIds.size === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 tabular-nums"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Selected ({selectedVariantIds.size})
              </button>
            </div>
          </div>

          {filteredLabels.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-600">
              No barcode labels match the current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredLabels.map(({ product, variant }) => {
                const isSelected = selectedVariantIds.has(variant.id);
                return (
                  <div
                    key={variant.id}
                    className={`rounded-lg border p-4 transition-colors ${
                      isSelected
                        ? 'border-emerald-500 bg-[#F0FDF4]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <button
                        type="button"
                        onClick={() => toggleSelectVariant(variant.id)}
                        className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-slate-900"
                        aria-pressed={isSelected}
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border transition-colors ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        {variant.barcode_format === 'EAN13' ? 'EAN-13' : 'Code 128'} · 2×1 in
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenPrintModal([{ productName: product.name, variant }])}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print / Export
                      </button>
                    </div>

                    <BarcodeLabel
                      mode="sticker"
                      productName={product.name}
                      weightLabel={variant.label}
                      sku={variant.sku}
                      priceRupees={variant.price_rupees}
                      barcodeValue={variant.barcode_value}
                      barcodeFormat={variant.barcode_format}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
