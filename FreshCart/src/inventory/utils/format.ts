import { ProductVariant, StockStatus } from '../types/inventory';

export function formatRupees(amount: number): string {
  if (amount < 0) return `-${formatRupees(-amount)}`;
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** For example "25.5 kg". */
export const formatKg = (kg: number) => `${Number(kg.toFixed(3)).toLocaleString('en-IN')} kg`;

export function getStockStatus(variant: ProductVariant): StockStatus {
  if (variant.stock_quantity <= 0) return 'OUT_OF_STOCK';
  if (variant.stock_quantity <= variant.low_stock_threshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The 10 digits of an Indian mobile number, without +91 or a leading 0; null if it is not one. */
export function normalisePhone(value: string): string | null {
  return /^(?:91|0)?(\d{10})$/.exec(value.replace(/[\s()+-]/g, ''))?.[1] ?? null;
}
