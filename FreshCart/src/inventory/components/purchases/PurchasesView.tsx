import React, { useCallback, useEffect, useState } from 'react';
import { BookUser, ClipboardPlus, History } from 'lucide-react';

import { errorMessage, InventoryData, StockChange } from '../../api';
import {
  loadPurchaseTotals,
  loadSuppliers,
  Purchase,
  PurchaseTotals,
  Supplier,
} from '../../purchasesApi';
import { HsnCode, Product, ProductVariant, ToastMessage } from '../../types/inventory';
import { formatRupees } from '../../utils/format';
import { NewPurchase } from './NewPurchase';
import { PurchaseList } from './PurchaseList';
import { SupplierLedger } from './SupplierLedger';

interface PurchasesViewProps {
  shopId: string;
  products: Product[];
  variants: ProductVariant[];
  hsnCodes: HsnCode[];
  onRefresh: () => Promise<InventoryData>;
  onStockChanged: (changes: StockChange[]) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
  onCreateProduct: () => void;
}

const TABS = [
  { id: 'new', label: 'New Purchase', Icon: ClipboardPlus },
  { id: 'bills', label: 'Purchase Bills', Icon: History },
  { id: 'suppliers', label: 'Suppliers', Icon: BookUser },
] as const;

/** What the shop buys from its suppliers. */
export const PurchasesView: React.FC<PurchasesViewProps> = ({
  shopId,
  products,
  variants,
  hsnCodes,
  onRefresh,
  onStockChanged,
  onToast,
  onCreateProduct,
}) => {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('new');
  // A supplier whose bills were opened from the ledger.
  const [billsOf, setBillsOf] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [totals, setTotals] = useState<PurchaseTotals | null>(null);
  const [problem, setProblem] = useState('');

  const refresh = useCallback(
    () =>
      Promise.all([loadSuppliers(shopId), loadPurchaseTotals()]).then(
        ([loadedSuppliers, loadedTotals]) => {
          setSuppliers(loadedSuppliers);
          setTotals(loadedTotals);
          setProblem('');
        },
        (error) => setProblem(errorMessage(error))
      ),
    [shopId]
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSaved = (purchase: Purchase, changes: StockChange[]) => {
    onStockChanged(changes);
    onToast({
      type: 'success',
      title: 'Purchase saved',
      description: `${purchase.unit_count} units added to your stock. Total ${formatRupees(purchase.total_rupees)}.`,
    });
    void refresh();
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Purchases</h1>
          <p className="text-xs text-slate-600">
            Enter a supplier’s bill. The stock and buying prices update by themselves.
          </p>
        </div>
        <div
          role="group"
          aria-label="Purchase pages"
          className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
        >
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => {
                setBillsOf('');
                setTab(id);
              }}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs sm:px-3 font-semibold transition-colors ${
                tab === id ? 'bg-[#15803D] text-white' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="hidden h-3.5 w-3.5 min-[400px]:block" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {problem && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          {problem}
        </p>
      )}
      {tab === 'new' ? (
        <NewPurchase
          shopId={shopId}
          products={products}
          variants={variants}
          suppliers={suppliers}
          hsnCodes={hsnCodes}
          onRefresh={onRefresh}
          onSaved={handleSaved}
          onCreateProduct={onCreateProduct}
        />
      ) : tab === 'suppliers' ? (
        <SupplierLedger
          onOpenBills={(name) => {
            setBillsOf(name);
            setTab('bills');
          }}
        />
      ) : (
        <PurchaseList
          key={billsOf}
          initialSearch={billsOf}
          shopId={shopId}
          totals={totals}
          onChanged={refresh}
          onStockChanged={onStockChanged}
          onToast={onToast}
        />
      )}
    </div>
  );
};
