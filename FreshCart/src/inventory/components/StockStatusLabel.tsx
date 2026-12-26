import React from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { StockStatus, TransactionReason } from '../types/inventory';

export const StockStatusLabel: React.FC<{ status: StockStatus }> = ({ status }) => {
  if (status === 'OUT_OF_STOCK') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-red-100/90 px-2 py-0.5 text-xs font-medium text-red-700 whitespace-nowrap shrink-0">
        <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        Out of stock
      </span>
    );
  }
  if (status === 'LOW_STOCK') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-100/90 px-2 py-0.5 text-xs font-medium text-amber-800 whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
        Low stock
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      In stock
    </span>
  );
};

const REASON_STYLES: Record<TransactionReason, { label: string; cls: string }> = {
  SALE: { label: 'Sale', cls: 'text-slate-800 bg-slate-100' },
  RESTOCK: { label: 'Restock', cls: 'text-emerald-800 bg-emerald-50' },
  ADJUSTMENT: { label: 'Adjustment', cls: 'text-sky-800 bg-sky-50' },
  RETURN: { label: 'Return', cls: 'text-indigo-800 bg-indigo-50' },
  DAMAGE: { label: 'Damage', cls: 'text-red-700 bg-red-50' },
};

export const ReasonLabel: React.FC<{ reason: TransactionReason }> = ({ reason }) => {
  const cfg = REASON_STYLES[reason];
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
};
