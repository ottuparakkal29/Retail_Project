import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedData, SeedPayload } from './data/seedData';
import {
  ActiveTab,
  InventoryTransaction,
  PrintableLabelItem,
  Product,
  ProductVariant,
  ToastMessage,
  TransactionReason,
} from './types/inventory';
import { createId } from './utils/format';
import { Sidebar } from './components/Sidebar';
import { InventoryDashboard } from './components/InventoryDashboard';
import { CreateProductView } from './components/CreateProductView';
import { ScannerPosView, StockMutationResult } from './components/ScannerPosView';
import { AuditAndLabelsView } from './components/AuditAndLabelsView';
import { PrintLabelModal } from './components/PrintLabelModal';
import { BarcodeLabel } from './components/BarcodeLabel';
import { ToastContainer } from './components/ToastContainer';

const STORAGE_KEY = 'freshcart_inventory_state_v1';

function loadInitialState(): SeedPayload {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SeedPayload>;
      if (
        Array.isArray(parsed.products) &&
        Array.isArray(parsed.variants) &&
        Array.isArray(parsed.transactions) &&
        parsed.products.length > 0
      ) {
        return {
          products: parsed.products,
          variants: parsed.variants,
          transactions: parsed.transactions,
        };
      }
    }
  } catch {
    // Fall back to fresh seed data if storage is unavailable or corrupt
  }
  return createSeedData();
}

export function App() {
  const [store, setStore] = useState<SeedPayload>(() => loadInitialState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('inventory');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [printModalItems, setPrintModalItems] = useState<PrintableLabelItem[]>([]);
  const [printSheetItems, setPrintSheetItems] = useState<PrintableLabelItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore storage quota errors
    }
  }, [store]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = createId('toast');
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismissToast(id), 3800);
    },
    [dismissToast]
  );

  const existingBarcodes = useMemo(
    () => new Set(store.variants.map((v) => v.barcode_value.trim())),
    [store.variants]
  );

  const handleMutateStock = useCallback(
    (
      variantId: string,
      delta: number,
      reason: TransactionReason,
      options?: { silentToast?: boolean }
    ): StockMutationResult => {
      const current = storeRef.current;
      const variant = current.variants.find((v) => v.id === variantId);
      if (!variant) {
        return { ok: false, code: 'NOT_FOUND' };
      }
      const product = current.products.find((p) => p.id === variant.product_id);
      const nextStock = variant.stock_quantity + delta;
      if (nextStock < 0) {
        if (!options?.silentToast) {
          addToast({
            type: 'error',
            title: 'Insufficient stock',
            description: `${product?.name ?? variant.label} cannot drop below 0.`,
          });
        }
        return { ok: false, code: 'INSUFFICIENT_STOCK', product, variant };
      }

      const now = new Date().toISOString();
      const updatedVariant: ProductVariant = {
        ...variant,
        stock_quantity: nextStock,
        updated_at: now,
      };
      const transaction: InventoryTransaction = {
        id: createId('tx'),
        variant_id: variant.id,
        product_name: product?.name ?? 'Unknown Product',
        variant_label: variant.label,
        change_amount: delta,
        reason,
        previous_stock: variant.stock_quantity,
        new_stock: nextStock,
        created_at: now,
      };

      const nextStore: SeedPayload = {
        ...current,
        variants: current.variants.map((v) => (v.id === variantId ? updatedVariant : v)),
        transactions: [transaction, ...current.transactions],
      };
      storeRef.current = nextStore;
      setStore(nextStore);

      if (!options?.silentToast) {
        const sign = delta > 0 ? `+${delta}` : String(delta);
        const lowWarning = delta < 0 && nextStock <= variant.low_stock_threshold;
        addToast({
          type: lowWarning ? 'warning' : 'success',
          title: `${transaction.product_name} (${sign})`,
          description: `${variant.label} is now at ${nextStock} units.`,
        });
      }

      return { ok: true, product, variant: updatedVariant, transaction };
    },
    [addToast]
  );

  const handleCreateProduct = useCallback(
    (product: Product, variants: ProductVariant[]) => {
      const now = new Date().toISOString();
      const initialTx: InventoryTransaction[] = variants
        .filter((v) => v.stock_quantity > 0)
        .map((v) => ({
          id: createId('tx'),
          variant_id: v.id,
          product_name: product.name,
          variant_label: v.label,
          change_amount: v.stock_quantity,
          reason: 'RESTOCK',
          previous_stock: 0,
          new_stock: v.stock_quantity,
          created_at: now,
        }));

      setStore((prev) => ({
        products: [product, ...prev.products],
        variants: [...variants, ...prev.variants],
        transactions: [...initialTx, ...prev.transactions],
      }));

      addToast({
        type: 'success',
        title: `${product.name} created`,
        description: `${variants.length} weight ${variants.length === 1 ? 'variant' : 'variants'} added with unique barcodes.`,
      });
    },
    [addToast]
  );

  const handleResetDemoData = () => {
    const fresh = createSeedData();
    storeRef.current = fresh;
    setStore(fresh);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setPrintModalItems([]);
    addToast({
      type: 'info',
      title: 'Demo data restored',
      description: 'Reset to 4 master products, 11 variants, and initial audit history.',
    });
  };

  const handleTriggerPrint = (expandedItems: PrintableLabelItem[]) => {
    setPrintSheetItems(expandedItems);
    window.setTimeout(() => {
      window.print();
    }, 100);
  };

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <div className="inventory-app min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <Sidebar
        activeTab={activeTab}
        mobileOpen={mobileMenuOpen}
        onMobileOpenChange={setMobileMenuOpen}
        onSelectTab={handleSelectTab}
        onResetDemoData={handleResetDemoData}
      />

      {/* Main Content Viewport */}
      <div className="flex flex-1 flex-col lg:pl-60 no-print">
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-7 no-print">
          {activeTab === 'inventory' && (
            <InventoryDashboard
              products={store.products}
              variants={store.variants}
              onAdjustStock={(variantId, delta, reason) =>
                handleMutateStock(variantId, delta, reason)
              }
              onOpenPrintModal={setPrintModalItems}
              onNavigateCreate={() => handleSelectTab('create')}
            />
          )}

          {activeTab === 'create' && (
            <CreateProductView
              existingBarcodes={existingBarcodes}
              onCreateProduct={handleCreateProduct}
              onOpenPrintModal={setPrintModalItems}
              onNavigateInventory={() => handleSelectTab('inventory')}
            />
          )}

          {activeTab === 'scanner' && (
            <ScannerPosView
              products={store.products}
              variants={store.variants}
              onMutateStock={handleMutateStock}
            />
          )}

          {activeTab === 'audit' && (
            <AuditAndLabelsView
              products={store.products}
              variants={store.variants}
              transactions={store.transactions}
              onOpenPrintModal={setPrintModalItems}
            />
          )}
        </main>
      </div>

      {/* Print Preview Modal */}
      <PrintLabelModal
        items={printModalItems}
        onClose={() => setPrintModalItems([])}
        onPrint={handleTriggerPrint}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Dedicated Print-Only Thermal Sticker Sheet */}
      <div className="hidden print-only" aria-hidden="true">
        <div className="print-sticker-grid">
          {printSheetItems.map((item, idx) => (
            <div key={`${item.variant.id}_${idx}`} className="print-sticker-item">
              <BarcodeLabel
                mode="sticker"
                productName={item.productName}
                weightLabel={item.variant.label}
                sku={item.variant.sku}
                priceRupees={item.variant.price_rupees}
                barcodeValue={item.variant.barcode_value}
                barcodeFormat={item.variant.barcode_format}
                className="h-full border-none rounded-none"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default App;
