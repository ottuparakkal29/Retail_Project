import React, { useCallback, useMemo, useState } from 'react';
import {
  CalendarClock,
  Camera,
  ChevronDown,
  ChevronRight,
  Pencil,
  Minus,
  Plus,
  Printer,
  Search,
  Trash2,
  PackagePlus,
} from 'lucide-react';
import {
  HsnCode,
  PrintableLabelItem,
  Product,
  ProductVariant,
  StockStatus,
  TransactionReason,
} from '../types/inventory';
import { bulkLot } from '../utils/bulk';
import { tierDrafts, tierUnit } from '../utils/bulkTiers';
import { formatKg, formatRupees, getStockStatus } from '../utils/format';
import { calculateItemGst } from '../utils/gst';
import { marginOf, profitOn } from '../utils/profit';
import { ShopType, StockChange } from '../api';
import { ExpiryLot } from '../expiryApi';
import { expiryByItem, expiryText, SOON_DAYS } from '../utils/expiry';
import { BulkPriceDialog } from './BulkPriceDialog';
import { CodesDialog } from './CodesDialog';
import { DeleteProductsModal } from './DeleteProductsModal';
import { EditableNumber } from './EditableNumber';
import { ExpiryDialog } from './ExpiryDialog';
import { ProductGst } from './ProductGst';
import { ProductPhotoDialog } from './ProductPhotoDialog';
import { ProductThumbnail } from './ProductThumbnail';
import { StockStatusLabel } from './StockStatusLabel';

interface InventoryDashboardProps {
  products: Product[];
  variants: ProductVariant[];
  onAdjustStock: (variantId: string, delta: number, reason: TransactionReason) => void;
  // Each resolves to true when saved.
  onSetStock: (variantId: string, quantity: number) => Promise<boolean>;
  onSetPrice: (variantId: string, price: number) => Promise<boolean>;
  /** 0 removes it. */
  onSetCost: (variantId: string, cost: number) => Promise<boolean>;
  onSetGst: (productId: string, hsnCode: string, isTaxInclusive: boolean) => Promise<boolean>;
  /** Rejects when it could not be saved. */
  onChangePhoto: (product: Product, photo: Blob) => Promise<void>;
  hsnCodes: HsnCode[];
  shopType: ShopType;
  onCodesSaved: (variant: ProductVariant) => void;
  onBulkPriceSaved: (variant: ProductVariant) => void;
  expiryLots: ExpiryLot[];
  onExpiryChanged: (change: StockChange | null) => Promise<void>;
  onDeleteProducts: (productIds: string[]) => Promise<boolean>;
  onOpenPrintModal: (items: PrintableLabelItem[]) => void;
  onNavigateCreate: () => void;
}

/** The first bulk price, for example "5+ cartons: ₹3,000". */
function bulkText(variant: ProductVariant) {
  const unit = tierUnit(variant);
  const [first] = tierDrafts(variant.bulk_tiers, unit);
  return first
    ? `${first.from}+ ${unit.name}s: ${formatRupees(Number(first.price))}`
    : '+ Bulk price';
}

type StatusFilter = 'ALL' | StockStatus;

export const InventoryDashboard: React.FC<InventoryDashboardProps> = ({
  products,
  variants,
  onAdjustStock,
  onSetStock,
  onSetPrice,
  onSetCost,
  onSetGst,
  onChangePhoto,
  hsnCodes,
  shopType,
  onCodesSaved,
  onBulkPriceSaved,
  expiryLots,
  onExpiryChanged,
  onDeleteProducts,
  onOpenPrintModal,
  onNavigateCreate,
}) => {
  const [codesVariantId, setCodesVariantId] = useState('');
  const codesVariant = variants.find((v) => v.id === codesVariantId);
  const closeCodes = useCallback(() => setCodesVariantId(''), []);
  const [bulkVariantId, setBulkVariantId] = useState('');
  const bulkVariant = variants.find((v) => v.id === bulkVariantId);
  const closeBulk = useCallback(() => setBulkVariantId(''), []);
  const [expiryVariantId, setExpiryVariantId] = useState('');
  const expiryVariant = variants.find((v) => v.id === expiryVariantId);
  const closeExpiry = useCallback(() => setExpiryVariantId(''), []);
  const [photoProductId, setPhotoProductId] = useState('');
  const photoProduct = products.find((p) => p.id === photoProductId);
  const closePhoto = useCallback(() => setPhotoProductId(''), []);
  const [expiringOnly, setExpiringOnly] = useState(false);
  const expiry = useMemo(() => expiryByItem(expiryLots), [expiryLots]);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(products.map((p) => p.id)));
  const [missingGstOnly, setMissingGstOnly] = useState(false);
  const [missingCostOnly, setMissingCostOnly] = useState(false);
  // Tick boxes are shown only after pressing Delete items.
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [restockingVariantId, setRestockingVariantId] = useState<string | null>(null);
  const [restockAmount, setRestockAmount] = useState<string>('10');

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category))].sort(),
    [products]
  );

  const variantsByProduct = useMemo(() => {
    const map = new Map<string, ProductVariant[]>();
    for (const v of variants) {
      const list = map.get(v.product_id) ?? [];
      list.push(v);
      map.set(v.product_id, list);
    }
    return map;
  }, [variants]);

  const missingGstCount = products.filter((p) => p.gst_rate === null).length;
  const dated = variants.flatMap((v) => expiry.get(v.id) ?? []);
  const expiredCount = dated.filter(({ expired }) => expired > 0).length;
  const soonCount = dated.filter(({ soon }) => soon > 0).length;
  const missingCostCount = variants.filter((v) => !v.cost_rupees).length;

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let lowCount = 0;
    let outCount = 0;
    for (const v of variants) {
      totalUnits += v.stock_quantity;
      const st = getStockStatus(v);
      if (st === 'LOW_STOCK') lowCount++;
      if (st === 'OUT_OF_STOCK') outCount++;
    }
    return {
      totalProducts: products.length,
      totalVariants: variants.length,
      totalUnits,
      lowCount,
      outCount,
    };
  }, [products, variants]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .map((product) => {
        const allProductVariants = variantsByProduct.get(product.id) ?? [];
        const matchesProductText =
          !q ||
          product.name.toLowerCase().includes(q) ||
          product.category.toLowerCase().includes(q);

        const matchingVariants = allProductVariants.filter((v) => {
          const st = getStockStatus(v);
          const statusOk = statusFilter === 'ALL' || st === statusFilter;
          const textOk =
            matchesProductText ||
            v.label.toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q) ||
            v.barcode_value.toLowerCase().includes(q) ||
            !!v.carton_barcode?.includes(q);
          const dates = expiry.get(v.id);
          const expiryOk = !expiringOnly || !!(dates?.expired || dates?.soon);
          return statusOk && textOk && expiryOk && !(missingCostOnly && v.cost_rupees);
        });

        const categoryOk = categoryFilter === 'ALL' || product.category === categoryFilter;
        if (!categoryOk) return null;
        if (missingGstOnly && product.gst_rate !== null) return null;
        if (matchingVariants.length === 0) return null;

        return { product, variants: matchingVariants, allVariants: allProductVariants };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [products, variantsByProduct, searchQuery, categoryFilter, statusFilter, missingGstOnly, missingCostOnly, expiringOnly, expiry]);

  // Only what is on screen counts, so a filter never hides something about to be deleted.
  const selectedProducts = filteredProducts
    .map(({ product }) => product)
    .filter((product) => selectedIds.has(product.id));
  const allSelected =
    filteredProducts.length > 0 && selectedProducts.length === filteredProducts.length;

  const stopSelecting = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const handleDelete = async () => {
    const deleted = await onDeleteProducts(selectedProducts.map((product) => product.id));
    if (deleted) stopSelecting();
    return deleted;
  };

  const toggleSelected = (productId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(productId)) next.add(productId);
      return next;
    });
  };

  const toggleExpand = (productId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const allExpanded =
    filteredProducts.length > 0 && filteredProducts.every((fp) => expandedIds.has(fp.product.id));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(filteredProducts.map((fp) => fp.product.id)));
    }
  };

  const handleConfirmRestock = (variantId: string) => {
    const qty = parseInt(restockAmount, 10);
    if (!Number.isFinite(qty) || qty <= 0) return;
    onAdjustStock(variantId, qty, 'RESTOCK');
    setRestockingVariantId(null);
    setRestockAmount('10');
  };

  const clearFilters = () => {
    setSearchQuery('');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setMissingGstOnly(false);
    setMissingCostOnly(false);
    setExpiringOnly(false);
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    missingGstOnly ||
    missingCostOnly ||
    expiringOnly;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Live Inventory</h1>
          <p className="mt-1 text-sm text-slate-600">
            Expand master products to inspect weight variants, adjust stock, or print thermal barcode labels.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateCreate}
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Product
        </button>
      </div>

      {/* Single-surface KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-lg border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Master Products</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums font-display">
            {metrics.totalProducts}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Active catalog groups</p>
        </div>
        <div className="px-5 py-4 border-l lg:border-l-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Weight Variants</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums font-display">
            {metrics.totalVariants}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Tracked SKUs with barcodes</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Units on Hand</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums font-display">
            {metrics.totalUnits.toLocaleString('en-IN')}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Across all pack sizes</p>
        </div>
        <div className="px-5 py-4 border-l lg:border-l-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Stock Alerts</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums font-display text-slate-900">
            <span className={metrics.lowCount > 0 ? 'text-amber-600' : 'text-slate-900'}>
              {metrics.lowCount}
            </span>
            <span className="mx-1.5 text-slate-300 font-normal">/</span>
            <span className={metrics.outCount > 0 ? 'text-red-600' : 'text-slate-900'}>
              {metrics.outCount}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Low stock / Out of stock</p>
        </div>
      </div>

      {(expiredCount > 0 || soonCount > 0 || expiringOnly) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border px-5 py-3 text-sm ${
            expiredCount > 0
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span className="flex min-w-0 items-start gap-2">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {[
                expiredCount > 0 &&
                  `${expiredCount} ${expiredCount === 1 ? 'item has' : 'items have'} expired stock`,
                soonCount > 0 &&
                  `${soonCount} ${soonCount === 1 ? 'item expires' : 'items expire'} in the next ${SOON_DAYS} days`,
              ]
                .filter(Boolean)
                .join(' · ') || 'Nothing expires soon.'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setExpiringOnly((only) => !only)}
            className="font-semibold underline underline-offset-2"
          >
            {expiringOnly ? 'Show all items' : 'Show only these'}
          </button>
        </div>
      )}

      {(missingGstCount > 0 || missingGstOnly) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          <span>
            {missingGstCount === 0
              ? 'Every product has a GST rate now.'
              : `${missingGstCount} ${missingGstCount === 1 ? 'product has' : 'products have'} no GST rate yet.`}
          </span>
          <button
            type="button"
            onClick={() => setMissingGstOnly((only) => !only)}
            className="font-semibold underline underline-offset-2 hover:text-amber-700"
          >
            {missingGstOnly ? 'Show all products' : 'Show only these'}
          </button>
        </div>
      )}

      {(missingCostCount > 0 || missingCostOnly) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-white px-5 py-3 text-sm text-slate-700">
          <span>
            {missingCostCount === 0
              ? 'Every item has a buying price now.'
              : `${missingCostCount} ${missingCostCount === 1 ? 'item has' : 'items have'} no buying price yet, so the profit is not known.`}
          </span>
          <button
            type="button"
            onClick={() => setMissingCostOnly((only) => !only)}
            className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
          >
            {missingCostOnly ? 'Show all items' : 'Show only items without one'}
          </button>
        </div>
      )}

      {/* Filters & search toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search product, SKU, or barcode…"
              className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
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

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5"
            role="group"
            aria-label="Filter by stock status"
          >
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'IN_STOCK', label: 'In Stock' },
                { id: 'LOW_STOCK', label: 'Low' },
                { id: 'OUT_OF_STOCK', label: 'Out' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleExpandAll}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {allExpanded ? 'Collapse All' : 'Expand All'}
          </button>

          {!selecting && products.length > 0 && (
            <button
              type="button"
              onClick={() => setSelecting(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-red-300 hover:text-red-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete items
            </button>
          )}
        </div>
      </div>

      {/* Master products expandable table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-base font-semibold text-slate-900">No matching products found</p>
            <p className="mt-1 text-sm text-slate-600">
              {hasActiveFilters
                ? 'Try adjusting your search query, category, or stock status filter.'
                : 'Add your first master product to generate weight variants and barcodes.'}
            </p>
            <div className="mt-4">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onNavigateCreate}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Create Master Product
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {selecting && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-5 py-2.5">
                <label className="flex cursor-pointer items-center gap-3 py-1.5 text-sm font-medium text-slate-900">
                  <input
                    type="checkbox"
                    autoFocus
                    checked={allSelected}
                    ref={(box) => {
                      if (box) box.indeterminate = selectedProducts.length > 0 && !allSelected;
                    }}
                    onChange={() =>
                      setSelectedIds(
                        allSelected ? new Set() : new Set(filteredProducts.map((fp) => fp.product.id))
                      )
                    }
                    className="h-[18px] w-[18px] cursor-pointer accent-emerald-700"
                  />
                  {selectedProducts.length > 0
                    ? `${selectedProducts.length} selected`
                    : 'Select items to delete'}
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={stopSelecting}
                    className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={selectedProducts.length === 0}
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            )}
            {filteredProducts.map(({ product, variants: visibleVariants, allVariants }) => {
              const isExpanded = expandedIds.has(product.id) || hasActiveFilters;
              const totalStock = allVariants.reduce((sum, v) => sum + v.stock_quantity, 0);
              const lowInGroup = allVariants.filter((v) => getStockStatus(v) === 'LOW_STOCK').length;
              const outInGroup = allVariants.filter((v) => getStockStatus(v) === 'OUT_OF_STOCK').length;
              const prices = allVariants.flatMap((v) => v.price_rupees || []);
              const minPrice = prices.length ? Math.min(...prices) : 0;
              const maxPrice = prices.length ? Math.max(...prices) : 0;
              const priceRange =
                maxPrice === 0
                  ? 'No price yet'
                  : minPrice === maxPrice
                  ? formatRupees(minPrice)
                  : `${formatRupees(minPrice)} – ${formatRupees(maxPrice)}`;

              return (
                <div key={product.id}>
                  {/* Master Product Row */}
                  <div className={`flex items-stretch ${selectedIds.has(product.id) ? 'bg-emerald-50/60' : ''}`}>
                    {selecting && (
                      <label className="flex shrink-0 cursor-pointer items-center pl-5">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(product.id)}
                          onChange={() => toggleSelected(product.id)}
                          aria-label={`Select ${product.name}`}
                          className="h-[18px] w-[18px] cursor-pointer accent-emerald-700"
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleExpand(product.id)}
                      aria-expanded={isExpanded}
                      className="min-w-0 flex-1 flex items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-50/80 transition-colors"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span className="text-slate-400 shrink-0">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </span>
                        <ProductThumbnail src={product.image_url} alt={product.name} size="md" />
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold text-slate-900 font-display">
                            {product.name}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            <span>{product.category}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>Base unit: {product.base_unit}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {allVariants.length} {allVariants.length === 1 ? 'variant' : 'variants'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-6 shrink-0 text-right">
                        <div className="hidden md:block">
                          <p className="text-xs text-slate-500">Price range</p>
                          <p className="text-sm font-medium text-slate-900 tabular-nums">{priceRange}</p>
                        </div>
                        <div className="hidden min-w-[56px] md:block">
                          <p className="text-xs text-slate-500">GST</p>
                          <p
                            className={`text-sm font-medium tabular-nums ${
                              product.gst_rate === null ? 'text-amber-700' : 'text-slate-900'
                            }`}
                          >
                            {product.gst_rate === null ? 'Not set' : `${product.gst_rate}%`}
                          </p>
                        </div>
                        <div className="min-w-[80px]">
                          <p className="text-xs text-slate-500">Total stock</p>
                          <p className="text-sm font-semibold text-slate-900 tabular-nums">
                            {allVariants.every((v) => v.is_loose)
                              ? formatKg(totalStock)
                              : `${totalStock} units`}
                          </p>
                        </div>
                        <div className="hidden sm:block min-w-[116px] text-right">
                          {outInGroup > 0 ? (
                            <span className="text-xs font-medium text-red-700 tabular-nums">
                              {outInGroup} out of stock
                            </span>
                          ) : lowInGroup > 0 ? (
                            <span className="text-xs font-medium text-amber-700 tabular-nums">
                              {lowInGroup} low stock
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-emerald-700">All healthy</span>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Expanded Variants Table */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/40 overflow-x-auto">
                      <ProductGst product={product} hsnCodes={hsnCodes} onSave={onSetGst}>
                        <button
                          type="button"
                          onClick={() => setPhotoProductId(product.id)}
                          aria-label={`${product.image_url ? 'Change' : 'Add'} photo of ${product.name}`}
                          className="inline-flex items-center gap-1.5 py-1 font-medium text-emerald-700 hover:text-emerald-900"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          {product.image_url ? 'Change photo' : 'Add photo'}
                        </button>
                      </ProductGst>
                      <table className="w-full min-w-[960px] text-left border-collapse border-t border-slate-200/80">
                        <thead>
                          <tr className="border-b border-slate-200/80 text-xs font-medium text-slate-500">
                            <th className="py-2.5 pl-14 pr-2">Variant</th>
                            <th className="py-2.5 px-2">Barcode &amp; SKU</th>
                            <th className="py-2.5 px-2 text-right">Price</th>
                            <th className="py-2.5 px-2 text-right">Buying Price</th>
                            <th className="py-2.5 px-2 text-right">GST</th>
                            <th className="py-2.5 px-2 text-right">Live Stock</th>
                            <th className="py-2.5 px-2">Status</th>
                            <th className="py-2.5 pl-2 pr-5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 text-sm">
                          {visibleVariants.map((variant) => {
                            const status = getStockStatus(variant);
                            const rowBg =
                              status === 'OUT_OF_STOCK'
                                ? 'bg-red-50/65 hover:bg-red-50'
                                : status === 'LOW_STOCK'
                                  ? 'bg-amber-50/75 hover:bg-amber-50'
                                  : 'bg-white hover:bg-slate-50/70';

                            const gst =
                              product.gst_rate === null
                                ? null
                                : calculateItemGst({
                                    price: variant.price_rupees,
                                    gstRate: product.gst_rate,
                                  });

                            const earned = variant.cost_rupees && variant.price_rupees > 0
                              ? profitOn(variant.price_rupees, variant.cost_rupees, product.gst_rate)
                              : null;

                            const dates = expiry.get(variant.id);
                            const isRestocking = restockingVariantId === variant.id;

                            return (
                              <tr key={variant.id} className={`transition-colors ${rowBg}`}>
                                <td className="py-2.5 pl-14 pr-2">
                                  <p className="min-w-20 font-medium text-slate-900">{variant.label}</p>
                                  <p className="text-xs text-slate-500 tabular-nums">
                                    {variant.is_loose
                                      ? 'Counted in kg'
                                      : variant.pack_quantity > 1
                                      ? `${variant.pack_quantity} units inside`
                                      : `${variant.weight_value} ${variant.weight_unit}`}{' '}
                                    · Alert ≤{' '}
                                    {variant.low_stock_threshold}
                                  </p>
                                </td>
                                <td className="py-2.5 px-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setCodesVariantId(variant.id)}
                                    aria-label={`Edit barcodes of ${variant.label}`}
                                    title="Edit barcodes"
                                    className="group -ml-1.5 inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-xs font-medium text-slate-900 tabular-nums transition-colors hover:bg-slate-200/70"
                                  >
                                    {variant.barcode_value}
                                    <Pencil
                                      className="h-3 w-3 text-slate-500 group-hover:text-emerald-700"
                                      aria-hidden="true"
                                    />
                                  </button>
                                  <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                                    {variant.sku}
                                  </p>
                                  {variant.carton_quantity && (
                                    <p className="text-[11px] text-slate-500 tabular-nums">
                                      {variant.is_loose
                                        ? `Sack of ${variant.carton_quantity} kg`
                                        : `Carton of ${variant.carton_quantity}`}
                                      {variant.carton_barcode && (
                                        <span className="block font-mono">{variant.carton_barcode}</span>
                                      )}
                                    </p>
                                  )}
                                  {shopType === 'manufacturer' && !bulkLot(variant) && (
                                    <button
                                      type="button"
                                      onClick={() => setCodesVariantId(variant.id)}
                                      title="Shops buy full cartons and sacks. Enter the size of one."
                                      className="block text-left text-[11px] font-semibold text-amber-800 underline underline-offset-2"
                                    >
                                      Not online: set {variant.is_loose ? 'sack' : 'carton'} size
                                    </button>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-sm font-medium text-slate-900 tabular-nums whitespace-nowrap">
                                  <EditableNumber
                                    value={variant.base_price_rupees ?? variant.price_rupees}
                                    display={
                                      variant.price_rupees > 0
                                        ? formatRupees(variant.base_price_rupees ?? variant.price_rupees)
                                        : 'No price yet'
                                    }
                                    label={`price for ${variant.label}`}
                                    prefix="₹"
                                    decimals={2}
                                    min={0.01}
                                    max={999999}
                                    onSave={(price) => onSetPrice(variant.id, price)}
                                  />
                                  <p className="px-1.5 font-sans text-xs font-normal text-slate-500">
                                    {variant.price_rupees === 0
                                      ? 'Set it in Repacking'
                                      : variant.base_price_rupees
                                      ? `Customer pays ${formatRupees(variant.price_rupees)}`
                                      : 'With GST'}
                                  </p>
                                  {variant.price_rupees > 0 && (shopType !== 'retailer' || !!variant.bulk_tiers) && (
                                    <button
                                      type="button"
                                      onClick={() => setBulkVariantId(variant.id)}
                                      aria-label={`Bulk price of ${product.name}, ${variant.label}`}
                                      className="px-1.5 font-sans text-xs font-medium text-emerald-700 hover:text-emerald-900 hover:underline"
                                    >
                                      {bulkText(variant)}
                                    </button>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                                  <EditableNumber
                                    value={variant.cost_rupees ?? 0}
                                    display={
                                      variant.cost_rupees ? formatRupees(variant.cost_rupees) : 'Add'
                                    }
                                    label={`buying price for ${variant.label}`}
                                    prefix="₹"
                                    decimals={2}
                                    min={0}
                                    max={999999}
                                    onSave={(cost) => onSetCost(variant.id, cost)}
                                  />
                                  {earned && (
                                    <p
                                      className={`px-1.5 text-xs font-medium ${
                                        earned.profit < 0 ? 'text-red-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      {earned.profit < 0 ? 'Loss' : 'Profit'}{' '}
                                      {formatRupees(Math.abs(earned.profit))} ·{' '}
                                      {Math.abs(marginOf(earned) ?? 0).toFixed(0)}%
                                    </p>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums whitespace-nowrap">
                                  {gst ? (
                                    <>
                                      <p className="font-medium text-slate-900">
                                        {formatRupees(gst.gst)}
                                        <span className="ml-1.5 text-xs font-normal text-slate-500">
                                          {gst.rate}%
                                        </span>
                                      </p>
                                      <p className="text-xs text-slate-500">
                                        {formatRupees(gst.taxable)} before GST
                                      </p>
                                    </>
                                  ) : (
                                    <span className="text-xs font-medium text-amber-700">Not set</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onAdjustStock(variant.id, -1, 'ADJUSTMENT')}
                                      disabled={variant.stock_quantity <= 0}
                                      className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35"
                                      aria-label={`Decrease stock for ${variant.label}`}
                                      title="Deduct 1 (Adjustment)"
                                    >
                                      <Minus className="h-3.5 w-3.5" />
                                    </button>
                                    <EditableNumber
                                      value={variant.stock_quantity}
                                      display={String(variant.stock_quantity)}
                                      label={`stock for ${variant.label}`}
                                      decimals={3}
                                      min={0}
                                      max={99999}
                                      onSave={(quantity) => onSetStock(variant.id, quantity)}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => onAdjustStock(variant.id, 1, 'RESTOCK')}
                                      className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                      aria-label={`Increase stock for ${variant.label}`}
                                      title="Add 1 (Restock)"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 whitespace-nowrap">
                                  <StockStatusLabel status={status} />
                                  {(dates || variant.stock_quantity > 0) && (
                                    <button
                                      type="button"
                                      onClick={() => setExpiryVariantId(variant.id)}
                                      aria-label={`Expiry dates of ${variant.label}`}
                                      className={`mt-1 block w-[72px] whitespace-normal rounded px-0.5 text-left text-[11px] font-medium leading-tight tabular-nums underline-offset-2 hover:underline ${
                                        dates?.expired
                                          ? 'text-red-700'
                                          : dates?.soon
                                            ? 'text-amber-800'
                                            : 'text-slate-500'
                                      }`}
                                    >
                                      {dates?.expired
                                        ? `${dates.expired}${variant.is_loose ? ' kg' : ''} expired`
                                        : dates
                                          ? expiryText(dates.lots[0].expires_on)
                                          : 'Add expiry'}
                                    </button>
                                  )}
                                </td>
                                <td className="py-2.5 pl-2 pr-5 text-right whitespace-nowrap">
                                  {isRestocking ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <input
                                        type="number"
                                        min={1}
                                        max={9999}
                                        value={restockAmount}
                                        onChange={(e) => setRestockAmount(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleConfirmRestock(variant.id);
                                          if (e.key === 'Escape') setRestockingVariantId(null);
                                        }}
                                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-emerald-600 focus:outline-none"
                                        aria-label="Restock quantity"
                                        autoFocus
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleConfirmRestock(variant.id)}
                                        className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                                      >
                                        Add
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setRestockingVariantId(null)}
                                        className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRestockingVariantId(variant.id);
                                          setRestockAmount('10');
                                        }}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                                      >
                                        <PackagePlus className="h-3.5 w-3.5" />
                                        Restock
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenPrintModal([{ productName: product.name, variant }])
                                        }
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-600 hover:text-emerald-700 transition-colors whitespace-nowrap"
                                      >
                                        <Printer className="h-3.5 w-3.5" />
                                        Label
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {codesVariant && (
        <CodesDialog
          productName={products.find((p) => p.id === codesVariant.product_id)?.name ?? 'Item'}
          variant={codesVariant}
          shopType={shopType}
          onClose={closeCodes}
          onSaved={onCodesSaved}
        />
      )}

      {photoProduct && (
        <ProductPhotoDialog product={photoProduct} onSave={onChangePhoto} onClose={closePhoto} />
      )}

      {bulkVariant && (
        <BulkPriceDialog
          productName={products.find((p) => p.id === bulkVariant.product_id)?.name ?? 'Item'}
          variant={bulkVariant}
          onClose={closeBulk}
          onSaved={onBulkPriceSaved}
        />
      )}

      {expiryVariant && (
        <ExpiryDialog
          productName={products.find((p) => p.id === expiryVariant.product_id)?.name ?? 'Item'}
          variant={expiryVariant}
          lots={expiry.get(expiryVariant.id)?.lots ?? []}
          onClose={closeExpiry}
          onChanged={onExpiryChanged}
        />
      )}

      {confirmingDelete && selectedProducts.length > 0 && (
        <DeleteProductsModal
          products={selectedProducts}
          onClose={() => setConfirmingDelete(false)}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
};
