export type PeriodInterval = 'daily' | 'monthly' | 'yearly';

export type ChartMetric = 'revenue' | 'units';

/** 'Shop bill' is for older bills, which did not record how the customer paid. */
export type PaymentMethod = 'UPI / Online' | 'COD' | 'Cash' | 'Pay Later' | 'Shop bill';

export type TransactionStatus = 'Completed' | 'Pending' | 'Cancelled';

export type TransactionFilter = 'All' | 'Online' | 'Cash' | 'Completed';

export interface TransactionItem {
  /** The pack, or its name when the pack no longer exists. */
  productKey: string;
  name: string;
  packSize: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Missing for sales from before GST was recorded. */
  gstRate?: number | null;
  hsnCode?: string | null;
  /** The buying price of one when it was sold. Empty when it was not known then. */
  cost?: number | null;
  /** Returned damaged: the shop does not get its buying price back. */
  isLost?: boolean;
}

/** A completed shop bill, an online order, or a refund. A refund's amounts are not negative. */
export interface Transaction {
  id: string;
  /** The order or bill number people see. */
  reference: string;
  customerName: string;
  customerPhone: string | null;
  channel: 'Shop bill' | 'Home delivery' | 'Pickup' | 'Refund';
  date: Date;
  paymentMethod: PaymentMethod;
  isPaid: boolean;
  /** The part of a shop bill that was not paid at once, or that a refund took off again. */
  credit?: number;
  status: TransactionStatus;
  /** Where the order is, e.g. Preparing. */
  stage: string;
  items: TransactionItem[];
  subtotal: number;
  /** A coupon's discount; also listed in charges. */
  discount: number;
  /** Everything added to the subtotal; a discount is negative. */
  charges: { label: string; amount: number }[];
  totalAmount: number;
}

export interface TransactionGroup {
  key: string;
  label: string;
  /** Without cancelled orders. */
  totalAmount: number;
  transactions: Transaction[];
}

export interface TopSellingProduct {
  id: string;
  name: string;
  sku: string;
  category: string;
  color: string;
}

export interface ProductPoint {
  revenue: number;
  units: number;
}

export interface SalesPoint {
  key: string;
  label: string;
  fullLabel: string;
  totalRevenue: number;
  totalOrders: number;
  totalUnits: number;
  products: Record<string, ProductPoint>;
}

export interface TopSellingSeries {
  product: TopSellingProduct;
  totalRevenue: number;
  totalUnits: number;
  /** null when it was not sold in the period before. */
  growthPercent: number | null;
}

export interface AnalyticsMetrics {
  totalRevenue: number;
  /** null when there was nothing in the period before to compare with. */
  revenueTrendPercent: number | null;
  totalOrders: number;
  ordersTrendPercent: number | null;
  averageOrderValue: number;
  onlineSettlements: number;
  onlineSharePercent: number;
  completionRate: number;
  comparisonLabel: string;
}

export interface SalesAnalytics {
  interval: PeriodInterval;
  periodLabel: string;
  metrics: AnalyticsMetrics;
  salesHistory: SalesPoint[];
  /** Best seller first. */
  topSelling: TopSellingSeries[];
  /** Everything in the period, newest first. */
  transactions: Transaction[];
}
