import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { assignDelivery, DeliveryTeam, loadDeliveryTeam } from '@/lib/delivery';
import {
  confirmDelivery,
  loadShopOrders,
  Order,
  OrderStatus,
  setOrderStatus,
  withOrderStatus,
  ShopOrders,
  watchOrders,
} from '@/lib/orders';
import { loadShopReturns, ShopReturns } from '@/lib/returns';
import { supabase } from '@/lib/supabase';

import {
  adjustStock,
  changeBillItem,
  clearBill,
  finishBill,
  FinishedBill,
  setBillCustomer,
  setBillDiscount,
  changeProductImage,
  createProduct,
  StockChange,
  deleteProducts,
  errorCode,
  errorMessage,
  InventoryData,
  loadBill,
  fillMissingImages,
  loadInventory,
  loadShop,
  openCarton,
  setCost,
  setPrice,
  setProductGst,
  setProductImage,
  setStock,
  Shop,
  subscribeToChanges,
  uploadProductImage,
} from './api';
import {
  ActiveTab,
  OpenBill,
  PrintableLabelItem,
  Product,
  ProductVariant,
  Sale,
  StockMutationResult,
  ToastMessage,
  TransactionReason,
} from './types/inventory';
import { openedForBilling, openedForProfile } from './utils/device';
import { createId, formatRupees } from './utils/format';
import { playScanBeep } from './utils/sound';
import { SignInView } from './components/SignInView';
import { BusinessProfile } from '@/account/BusinessProfile';
import { ShopGate } from '@/account/ShopGate';
import { ReturnsView } from './components/returns/ReturnsView';
import { Sidebar } from './components/Sidebar';
import { InventoryDashboard } from './components/InventoryDashboard';
import { CreateProductView } from './components/CreateProductView';
import { BillingView } from './components/BillingView';
import { OrdersView } from './components/OrdersView';
import { PurchasesView } from './components/purchases/PurchasesView';
import { RepackingView } from './components/repacking/RepackingView';
import { ExpensesView } from './components/expenses/ExpensesView';
import { CreditView } from './components/credit/CreditView';
import { CashView } from './components/cash/CashView';
import { AttendanceView } from './components/staff/AttendanceView';
import { AccountingView } from './components/staff/AccountingView';
import { DeliveryTeamView } from './components/DeliveryTeamView';
import { AnalyticsView } from './analytics/AnalyticsView';
import { AuditAndLabelsView } from './components/AuditAndLabelsView';
import { PrintLabelModal } from './components/PrintLabelModal';
import { Sticker, stickerSize } from './components/PackSticker';
import { ToastContainer } from './components/ToastContainer';

// Backup for live updates while billing, for networks that block them.
const BILL_POLL_MS = 3000;

// So that the shop sees when someone joins or becomes free.
const TEAM_POLL_MS = 15000;
const RETURNS_POLL_MS = 15000;
/** On the page with the live map. */
const TEAM_LIVE_POLL_MS = 5000;

const EMPTY_BILL: OpenBill = {
  isStarted: false,
  customerName: '',
  customerPhone: '',
  phoneConnected: false,
  nextBillNumber: '',
  discount: 0,
  discountIsPercent: true,
  items: [],
};

const signOut = () => {
  // Local scope: only this device is signed out, even when offline.
  void supabase.auth.signOut({ scope: 'local' });
};

// Signs the shop in and loads its inventory, then hands over to the dashboard.
export function App() {
  // undefined while the saved session is being read.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<{ userId: string; shop: Shop; data: InventoryData } | null>(
    null
  );
  const [problem, setProblem] = useState('');
  const [hasNoShop, setHasNoShop] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setLoaded(null);
    setProblem('');
    setHasNoShop(false);
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const shop = await loadShop(userId);
        if (!shop) {
          if (!cancelled) setHasNoShop(true);
          return;
        }
        const data = await loadInventory(shop.id);
        if (!cancelled) setLoaded({ userId, shop, data });
      } catch (error) {
        if (!cancelled) setProblem(errorMessage(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  if (userId && loaded?.userId === userId) {
    return (
      <Dashboard
        key={loaded.shop.id}
        userId={userId}
        shop={loaded.shop}
        initialData={loaded.data}
      />
    );
  }

  return (
    <div className="inventory-app min-h-screen bg-[#F8FAFC] text-slate-900 flex items-center justify-center p-4">
      {userId === null ? (
        <SignInView newAccountUrl="/login?new=shop" />
      ) : userId && hasNoShop ? (
        <ShopGate
          key={userId}
          userId={userId}
          onRetry={() => setAttempt((n) => n + 1)}
          onSignOut={signOut}
        />
      ) : problem ? (
        <div className="max-w-sm text-center space-y-4" role="alert">
          <p className="text-sm text-slate-700">{problem}</p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={signOut}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-600" role="status">
          Loading your inventory…
        </p>
      )}
    </div>
  );
}

function Dashboard({
  userId,
  shop,
  initialData,
}: {
  userId: string;
  shop: Shop;
  initialData: InventoryData;
}) {
  const [store, setStore] = useState<InventoryData>(initialData);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    openedForBilling() ? 'billing' : openedForProfile() ? 'profile' : 'inventory'
  );
  // null until it has loaded.
  const [bill, setBill] = useState<OpenBill | null>(null);
  // This device is a phone being used as the scanner.
  const [isScanner, setIsScanner] = useState(false);
  // Online orders; null until they have loaded.
  const [shopOrders, setShopOrders] = useState<ShopOrders | null>(null);
  const [ordersProblem, setOrdersProblem] = useState('');
  // Delivery people; null until they have loaded.
  const [team, setTeam] = useState<DeliveryTeam | null>(null);
  const [teamProblem, setTeamProblem] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [printModalItems, setPrintModalItems] = useState<PrintableLabelItem[]>([]);
  const [printSheetItems, setPrintSheetItems] = useState<PrintableLabelItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Only the newest refresh may update the screen.
  const refreshId = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    const data = await loadInventory(shop.id);
    if (id === refreshId.current) setStore(data);
    return data;
  }, [shop.id]);

  // New products get their photo when they are added; this finds ones the seller added later.
  const lacksPhoto = initialData.products.some((product) => !product.image_url);
  useEffect(() => {
    if (!lacksPhoto) return;
    fillMissingImages()
      .then((count) => (count > 0 ? refresh() : undefined))
      // The page works without the photos; the next visit tries again.
      .catch(() => {});
  }, [lacksPhoto, refresh]);

  useEffect(() => {
    let timer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(timer);
      // A failed background refresh keeps the current data; the next change retries.
      timer = window.setTimeout(() => refresh().catch(() => {}), 400);
    };
    const unsubscribe = subscribeToChanges('product_variants', shop.id, scheduleRefresh);
    window.addEventListener('focus', scheduleRefresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', scheduleRefresh);
      unsubscribe();
    };
  }, [shop.id, refresh]);

  // Loads can finish out of order; one older than what is on screen is ignored.
  const billLoad = useRef({ started: 0, shown: 0 });
  const refreshBill = useCallback(async () => {
    const id = ++billLoad.current.started;
    const loadedBill = await loadBill(isScanner);
    if (id < billLoad.current.shown) return;
    billLoad.current.shown = id;
    setBill(loadedBill);
  }, [isScanner]);

  // Shows items scanned on the shop's other devices.
  useEffect(() => {
    if (activeTab !== 'billing') return;
    const sync = () => {
      if (document.visibilityState === 'visible') refreshBill().catch(() => {});
    };
    sync();
    const unsubscribeItems = subscribeToChanges('bill_items', shop.id, sync);
    const unsubscribeBill = subscribeToChanges('open_bills', shop.id, sync);
    const timer = window.setInterval(sync, BILL_POLL_MS);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      unsubscribeItems();
      unsubscribeBill();
    };
  }, [activeTab, shop.id, refreshBill]);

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

  // Orders already announced, so each new one is announced once.
  const knownOrderIds = useRef<Set<string> | null>(null);
  // Loads can finish out of order; one older than what is on screen is ignored.
  const orderLoad = useRef({ started: 0, shown: 0 });
  const refreshOrders = useCallback(async () => {
    const id = ++orderLoad.current.started;
    try {
      const result = await loadShopOrders(shop.id);
      const loaded = result.orders;
      if (id < orderLoad.current.shown) return;
      orderLoad.current.shown = id;
      const known = knownOrderIds.current;
      const arrived = known
        ? loaded.filter((order) => order.status === 'pending' && !known.has(order.id))
        : [];
      knownOrderIds.current = new Set(loaded.map((order) => order.id));
      setShopOrders(result);
      setOrdersProblem('');
      if (arrived.length > 0) {
        playScanBeep('success');
        addToast({
          type: 'info',
          title: arrived.length === 1 ? 'New online order' : `${arrived.length} new online orders`,
          description: arrived
            .map(
              (order) => `${order.customer_name ?? 'Customer'}, ${formatRupees(order.total_amount)}`
            )
            .join(' · '),
        });
      }
    } catch (error) {
      // Orders that already loaded stay on screen; the next check tries again.
      setOrdersProblem(errorMessage(error));
    }
  }, [shop.id, addToast]);

  useEffect(() => {
    void refreshOrders();
    return watchOrders('business_id', shop.id, refreshOrders);
  }, [shop.id, refreshOrders]);

  // Shows a saved change at once, without waiting for the orders to load again.
  const showOrderStatus = useCallback(
    (orderId: string, status: OrderStatus, reason?: string) => {
      // Loads that started before the save may still bring the old status.
      orderLoad.current.shown = orderLoad.current.started + 1;
      setShopOrders((prev) => prev && withOrderStatus(prev, orderId, status, reason));
      void refreshOrders();
    },
    [refreshOrders]
  );

  const handleSetOrderStatus = useCallback(
    async (order: Order, status: OrderStatus, reason?: string): Promise<boolean> => {
      try {
        await setOrderStatus(order.id, status, reason);
      } catch (error) {
        addToast({ type: 'error', title: 'Order not changed', description: errorMessage(error) });
        await refreshOrders();
        return false;
      }
      showOrderStatus(order.id, status, reason);
      // A rejected order puts its items back in stock.
      if (status === 'rejected') refresh().catch(() => {});
      return true;
    },
    [addToast, refresh, refreshOrders, showOrderStatus]
  );

  const [shopReturns, setShopReturns] = useState<ShopReturns | null>(null);
  const [returnsProblem, setReturnsProblem] = useState('');
  // Requests already announced, so each new one is announced once.
  const knownReturnIds = useRef<Set<string> | null>(null);
  const returnLoad = useRef({ started: 0, shown: 0 });
  const refreshReturns = useCallback(async () => {
    const id = ++returnLoad.current.started;
    try {
      const loaded = (await loadShopReturns()) ?? { days: 0, returns: [] };
      if (id < returnLoad.current.shown) return;
      returnLoad.current.shown = id;
      const known = knownReturnIds.current;
      const arrived = known
        ? loaded.returns.filter((item) => item.status === 'requested' && !known.has(item.id))
        : [];
      knownReturnIds.current = new Set(loaded.returns.map((item) => item.id));
      setShopReturns(loaded);
      setReturnsProblem('');
      if (arrived.length > 0) {
        playScanBeep('success');
        addToast({
          type: 'info',
          title: arrived.length === 1 ? 'New return request' : `${arrived.length} new return requests`,
          description: arrived
            .map((item) => `${item.customer_name ?? 'Customer'}, order ${item.order_number}`)
            .join(' · '),
        });
      }
    } catch (error) {
      // Returns that already loaded stay on screen; the next check tries again.
      setReturnsProblem(errorMessage(error));
    }
  }, [addToast]);

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') void refreshReturns();
    };
    const first = window.setTimeout(sync, 0);
    const timer = window.setInterval(sync, RETURNS_POLL_MS);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [refreshReturns]);

  const teamLoad = useRef({ started: 0, shown: 0 });
  const refreshTeam = useCallback(async () => {
    const id = ++teamLoad.current.started;
    try {
      const loadedTeam = await loadDeliveryTeam();
      if (id < teamLoad.current.shown) return;
      teamLoad.current.shown = id;
      setTeam(loadedTeam);
      setTeamProblem('');
    } catch (error) {
      setTeamProblem(errorMessage(error));
    }
  }, []);

  const teamPollMs =
    activeTab === 'delivery' ? TEAM_LIVE_POLL_MS : ['orders', 'returns'].includes(activeTab) ? TEAM_POLL_MS : 0;
  useEffect(() => {
    if (!teamPollMs) return;
    const sync = () => {
      if (document.visibilityState === 'visible') void refreshTeam();
    };
    const first = window.setTimeout(sync, 0);
    const timer = window.setInterval(sync, teamPollMs);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [teamPollMs, refreshTeam]);

  const handleAssign = async (orderId: string, staffId: string | null): Promise<boolean> => {
    let saved = true;
    try {
      await assignDelivery(orderId, staffId);
      showOrderStatus(orderId, 'out_for_delivery');
    } catch (error) {
      saved = false;
      addToast({ type: 'error', title: 'Order not changed', description: errorMessage(error) });
      await refreshOrders();
    }
    await refreshTeam();
    return saved;
  };

  const handleConfirmDelivery = async (order: Order, code: string): Promise<string | null> => {
    try {
      await confirmDelivery(order.id, code);
    } catch (error) {
      return errorMessage(error);
    }
    showOrderStatus(order.id, 'delivered');
    return null;
  };

  const existingBarcodes = useMemo(
    () => new Set(store.variants.map((v) => v.barcode_value.trim())),
    [store.variants]
  );

  const handleMutateStock = useCallback(
    async (
      variantId: string,
      delta: number,
      reason: TransactionReason
    ): Promise<StockMutationResult> => {
      try {
        const { variant, transaction } = await adjustStock(variantId, delta, reason);
        setStore((prev) => ({
          ...prev,
          variants: prev.variants.map((v) => (v.id === variantId ? variant : v)),
          transactions: [transaction, ...prev.transactions.filter((t) => t.id !== transaction.id)],
        }));
        const sign = delta > 0 ? `+${delta}` : String(delta);
        const lowWarning = delta < 0 && variant.stock_quantity <= variant.low_stock_threshold;
        addToast({
          type: lowWarning ? 'warning' : 'success',
          title: `${transaction.product_name} (${sign})`,
          description: `${variant.label} is now at ${variant.stock_quantity} units.`,
        });
        return { ok: true, variant };
      } catch (error) {
        const code = errorCode(error);
        const message = errorMessage(error);
        addToast({
          type: 'error',
          title: code === 'INSUFFICIENT_STOCK' ? 'Insufficient stock' : 'Stock not changed',
          description: message,
        });
        // What we showed was out of date, so fetch the real stock.
        if (code === 'INSUFFICIENT_STOCK' || code === 'NOT_FOUND') refresh().catch(() => {});
        return { ok: false, message };
      }
    },
    [addToast, refresh]
  );

  /** Runs an edit from the inventory table and confirms it. Resolves to true when saved. */
  const saveEdit = useCallback(
    async (
      failedTitle: string,
      save: () => Promise<{ title: string; description: string }>
    ): Promise<boolean> => {
      try {
        addToast({ type: 'success', ...(await save()) });
        return true;
      } catch (error) {
        addToast({ type: 'error', title: failedTitle, description: errorMessage(error) });
        if (errorCode(error) === 'NOT_FOUND') refresh().catch(() => {});
        return false;
      }
    },
    [addToast, refresh]
  );

  const productName = (variant: ProductVariant) =>
    store.products.find((p) => p.id === variant.product_id)?.name ?? 'Item';

  const handleSetStock = (variantId: string, quantity: number) =>
    saveEdit('Stock not changed', async () => {
      const { variant, transaction } = await setStock(variantId, quantity);
      setStore((prev) => ({
        ...prev,
        variants: prev.variants.map((v) => (v.id === variantId ? variant : v)),
        transactions: transaction
          ? [transaction, ...prev.transactions.filter((t) => t.id !== transaction.id)]
          : prev.transactions,
      }));
      return {
        title: 'Stock updated',
        description: `${productName(variant)} (${variant.label}) is now at ${variant.stock_quantity} units.`,
      };
    });

  const handleSetPrice = (variantId: string, price: number) =>
    saveEdit('Price not changed', async () => {
      const variant = await setPrice(variantId, price);
      setStore((prev) => ({
        ...prev,
        variants: prev.variants.map((v) => (v.id === variantId ? variant : v)),
      }));
      return {
        title: 'Price updated',
        description: `Customers now pay ${formatRupees(variant.price_rupees)} for ${productName(variant)} (${variant.label}).`,
      };
    });

  const handleSetCost = (variantId: string, cost: number) =>
    saveEdit('Buying price not changed', async () => {
      const variant = await setCost(variantId, cost);
      setStore((prev) => ({
        ...prev,
        variants: prev.variants.map((v) => (v.id === variantId ? variant : v)),
      }));
      const name = `${productName(variant)} (${variant.label})`;
      return variant.cost_rupees
        ? {
            title: 'Buying price updated',
            description: `You pay ${formatRupees(variant.cost_rupees)} for ${name}.`,
          }
        : { title: 'Buying price removed', description: name };
    });

  /** Rejects when it was not saved; the dialog then says why. */
  const handleChangePhoto = async (product: Product, photo: Blob) => {
    const image_url = await changeProductImage(shop.id, product.id, photo);
    // Makes a refresh that started before the change get ignored.
    refreshId.current++;
    setStore((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === product.id ? { ...p, image_url } : p)),
    }));
    addToast({ type: 'success', title: 'Photo saved', description: product.name });
  };

  const showSaved = (title: string) => (variant: ProductVariant) => {
    setStore((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => (v.id === variant.id ? variant : v)),
    }));
    addToast({
      type: 'success',
      title,
      description: `${productName(variant)} (${variant.label})`,
    });
  };

  const handleSetGst = (productId: string, hsnCode: string, isTaxInclusive: boolean) =>
    saveEdit('GST not changed', async () => {
      await setProductGst(productId, hsnCode, isTaxInclusive);
      // The customer price can change too, so everything is loaded again.
      await refresh().catch(() => {});
      const name = store.products.find((p) => p.id === productId)?.name ?? 'Product';
      const rate = store.hsnCodes.find((item) => item.hsn_code === hsnCode)?.gst_rate;
      return { title: 'GST updated', description: `${name} is now at ${rate}% GST.` };
    });

  /** Shows stock and buying prices that a purchase has changed. */
  const showStockChanges = useCallback((changes: StockChange[]) => {
    const changed = new Map(changes.map(({ variant }) => [variant.id, variant]));
    const added = changes.map(({ transaction }) => transaction);
    const newIds = new Set(added.map((t) => t.id));
    setStore((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => changed.get(v.id) ?? v),
      transactions: [...added, ...prev.transactions.filter((t) => !newIds.has(t.id))],
    }));
  }, []);

  /** Opens one box from stock. Resolves to true when saved. */
  const handleOpenCarton = (cartonId: string, unitId: string) =>
    saveEdit('Box not opened', async () => {
      const changes = await openCarton(cartonId, unitId);
      const changed = new Map(changes.map(({ variant }) => [variant.id, variant]));
      const added = changes.map(({ transaction }) => transaction);
      const newIds = new Set(added.map((t) => t.id));
      setStore((prev) => ({
        ...prev,
        variants: prev.variants.map((v) => changed.get(v.id) ?? v),
        transactions: [...added, ...prev.transactions.filter((t) => !newIds.has(t.id))],
      }));
      return {
        title: 'Box opened',
        description: changes
          .map(({ variant }) => `${variant.label}: ${variant.stock_quantity} in stock`)
          .join(' · '),
      };
    });

  const handleDeleteProducts = (productIds: string[]) =>
    saveEdit('Nothing was deleted', async () => {
      await deleteProducts(productIds);
      const ids = new Set(productIds);
      const names = store.products.filter((p) => ids.has(p.id)).map((p) => p.name);
      // Also makes a refresh that started before the delete get ignored.
      refreshId.current++;
      setStore((prev) => ({
        ...prev,
        products: prev.products.filter((p) => !ids.has(p.id)),
        variants: prev.variants.filter((v) => !ids.has(v.product_id)),
      }));
      return {
        title: ids.size === 1 ? 'Product deleted' : `${ids.size} products deleted`,
        description:
          names.length > 3 ? `${names.slice(0, 3).join(', ')} and more` : names.join(', '),
      };
    });

  /** Saves a change to the shared bill. Resolves to an error message, or null when saved. */
  const updateBill = useCallback(
    async (save: () => Promise<void>): Promise<string | null> => {
      let message: string | null = null;
      try {
        await save();
      } catch (error) {
        message = errorMessage(error);
        const code = errorCode(error);
        if (code === 'INSUFFICIENT_STOCK' || code === 'NOT_FOUND') refresh().catch(() => {});
      }
      // Not awaited: offline it retries for seconds, which would hold back the message.
      refreshBill().catch(() => {});
      return message;
    },
    [refresh, refreshBill]
  );

  const handleFinishBill = useCallback(
    async (finished: FinishedBill): Promise<{ sale: Sale } | { error: string }> => {
      try {
        const { changes, sale } = await finishBill(finished);
        const sold = new Map(changes.map(({ variant }) => [variant.id, variant]));
        const newIds = new Set(changes.map(({ transaction }) => transaction.id));
        setStore((prev) => ({
          ...prev,
          variants: prev.variants.map((v) => sold.get(v.id) ?? v),
          transactions: [
            ...changes.map(({ transaction }) => transaction),
            ...prev.transactions.filter((t) => !newIds.has(t.id)),
          ],
        }));
        // Also makes any older bill still loading get ignored.
        billLoad.current.shown = ++billLoad.current.started;
        setBill((prev) => ({ ...EMPTY_BILL, phoneConnected: prev?.phoneConnected ?? false }));
        // For the next bill's number.
        refreshBill().catch(() => {});
        return { sale };
      } catch (error) {
        const code = errorCode(error);
        if (code === 'BILL_CHANGED') {
          await Promise.all([refresh(), refreshBill()]).catch(() => {});
        }
        if (code === 'INSUFFICIENT_STOCK' || code === 'NOT_FOUND') {
          // Marks the short items on the bill with their real stock.
          await refresh().catch(() => {});
          return {
            error: 'Nothing was sold: some items no longer have enough stock. Check the bill.',
          };
        }
        return { error: errorMessage(error) };
      }
    },
    [refresh, refreshBill]
  );

  const handleCreateProduct = useCallback(
    async (product: Product, variants: ProductVariant[], image: Blob | null) => {
      try {
        // Photo first: if the upload fails nothing is saved, and Save can be pressed again.
        const imagePath = image ? await uploadProductImage(shop.id, image) : null;
        const productId = await createProduct(product, variants);
        if (imagePath) {
          await setProductImage(productId, imagePath).catch((error) =>
            addToast({
              type: 'warning',
              title: 'Product saved without its photo',
              description: errorMessage(error),
            })
          );
        }
        // Already saved: if only the refresh fails, do not report the save as failed.
        const data = await refresh().catch(() => null);
        addToast({
          type: 'success',
          title: `${product.name} created`,
          description: `${variants.length} weight ${variants.length === 1 ? 'variant' : 'variants'} added with unique barcodes.`,
        });
        const saved = data?.products.find((p) => p.id === productId);
        return saved
          ? { product: saved, variants: data!.variants.filter((v) => v.product_id === productId) }
          : { product, variants };
      } catch (error) {
        addToast({ type: 'error', title: 'Product not saved', description: errorMessage(error) });
        return null;
      }
    },
    [addToast, refresh, shop.id]
  );

  const closePrintModal = useCallback(() => setPrintModalItems([]), []);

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
        shopName={shop.name}
        newOrderCount={
          (shopOrders?.orders ?? []).filter((order) => order.status === 'pending').length
        }
        newReturnCount={
          (shopReturns?.returns ?? []).filter((item) => item.status === 'requested').length
        }
        onSignOut={signOut}
      />

      {/* Main Content Viewport */}
      <div className="flex flex-1 flex-col lg:pl-60 no-print">
        {/* Has its own top bar, so it sits outside the padded page. */}
        {activeTab === 'analytics' && (
          <AnalyticsView
            shopId={shop.id}
            shopName={shop.name}
            products={store.products}
            variants={store.variants}
            hsnCodes={store.hsnCodes}
            onOpenInventory={() => handleSelectTab('inventory')}
            onOpenExpenses={() => handleSelectTab('expenses')}
            onToast={addToast}
          />
        )}

        <main
          hidden={activeTab === 'analytics'}
          className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-7 no-print"
        >
          {activeTab === 'inventory' && (
            <InventoryDashboard
              products={store.products}
              variants={store.variants}
              onAdjustStock={(variantId, delta, reason) =>
                handleMutateStock(variantId, delta, reason)
              }
              onSetStock={handleSetStock}
              onSetPrice={handleSetPrice}
              onSetCost={handleSetCost}
              onSetGst={handleSetGst}
              onChangePhoto={handleChangePhoto}
              shopType={shop.type}
              onCodesSaved={showSaved('Barcodes saved')}
              onBulkPriceSaved={showSaved('Bulk price saved')}
              expiryLots={store.expiryLots}
              onExpiryChanged={async (stockChange) => {
                if (stockChange) showStockChanges([stockChange]);
                // The date is saved already, so a failed load is not a failed save.
                await refresh().catch(() => {});
              }}
              hsnCodes={store.hsnCodes}
              onDeleteProducts={handleDeleteProducts}
              onOpenPrintModal={setPrintModalItems}
              onNavigateCreate={() => handleSelectTab('create')}
            />
          )}

          {activeTab === 'create' && (
            <CreateProductView
              shopId={shop.id}
              shopType={shop.type}
              products={store.products}
              variants={store.variants}
              hsnCodes={store.hsnCodes}
              onAddStock={handleMutateStock}
              onOpenCarton={handleOpenCarton}
              existingBarcodes={existingBarcodes}
              onCreateProduct={handleCreateProduct}
              onOpenPrintModal={setPrintModalItems}
              onNavigateInventory={() => handleSelectTab('inventory')}
            />
          )}

          {activeTab === 'purchases' && (
            <PurchasesView
              shopId={shop.id}
              products={store.products}
              variants={store.variants}
              hsnCodes={store.hsnCodes}
              onRefresh={refresh}
              onStockChanged={showStockChanges}
              onToast={addToast}
              onCreateProduct={() => handleSelectTab('create')}
            />
          )}

          {activeTab === 'repacking' && (
            <RepackingView
              shopId={shop.id}
              shopName={shop.name}
              products={store.products}
              variants={store.variants}
              hsnCodes={store.hsnCodes}
              takenBarcodes={existingBarcodes}
              onCreateProduct={handleCreateProduct}
              onRefresh={refresh}
              onStockChanged={showStockChanges}
              onOpenPrintModal={setPrintModalItems}
              onToast={addToast}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesView
              shopId={shop.id}
              onToast={addToast}
              onOpenAnalytics={() => handleSelectTab('analytics')}
            />
          )}

          {activeTab === 'billing' && (
            <BillingView
              products={store.products}
              variants={store.variants}
              expiryLots={store.expiryLots}
              shopId={shop.id}
              shopName={shop.name}
              bill={bill}
              onScannerChange={setIsScanner}
              onSetCustomer={(name, phone) => updateBill(() => setBillCustomer(name, phone))}
              onChangeItem={(variantId, delta) =>
                updateBill(() => changeBillItem(variantId, delta))
              }
              onSetDiscount={(value, isPercent) =>
                updateBill(() => setBillDiscount(value, isPercent))
              }
              onClearBill={() => updateBill(clearBill)}
              onFinishBill={handleFinishBill}
              onStockChanged={showStockChanges}
            />
          )}

          {activeTab === 'credit' && <CreditView shopId={shop.id} onToast={addToast} />}

          {activeTab === 'cash' && <CashView shopId={shop.id} onToast={addToast} />}

          {activeTab === 'attendance' && (
            <AttendanceView
              shopId={shop.id}
              shopName={shop.name}
              onOpenPayroll={() => handleSelectTab('accounting')}
              onToast={addToast}
            />
          )}

          {activeTab === 'accounting' && (
            <AccountingView
              shopId={shop.id}
              shopName={shop.name}
              products={store.products}
              variants={store.variants}
              onOpenAttendance={() => handleSelectTab('attendance')}
              onToast={addToast}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              shopOrders={shopOrders}
              products={store.products}
              variants={store.variants}
              problem={ordersProblem}
              people={team?.people ?? []}
              onAssign={(order, staffId) => handleAssign(order.id, staffId)}
              onSetStatus={handleSetOrderStatus}
              onConfirmDelivery={handleConfirmDelivery}
            />
          )}

          {activeTab === 'returns' && (
            <ReturnsView
              shopReturns={shopReturns}
              problem={returnsProblem}
              products={store.products}
              variants={store.variants}
              people={team?.people ?? []}
              onRefresh={refreshReturns}
              onStockChanged={showStockChanges}
              onToast={addToast}
            />
          )}

          {activeTab === 'delivery' && (
            <DeliveryTeamView
              team={team}
              problem={teamProblem}
              shopName={shop.name}
              onChanged={refreshTeam}
              onAssign={handleAssign}
            />
          )}

          {activeTab === 'profile' && <BusinessProfile userId={userId} />}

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
      {printModalItems.length > 0 && (
        <PrintLabelModal
          items={printModalItems}
          onClose={closePrintModal}
          onPrint={handleTriggerPrint}
        />
      )}

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Dedicated Print-Only Thermal Sticker Sheet */}
      <div className="hidden print-only" aria-hidden="true">
        <div className="print-sticker-grid">
          {printSheetItems.map((item, idx) => (
            <div
              key={`${item.variant.id}_${idx}`}
              className={`print-sticker-item print-sticker-${stickerSize(item)}`}
            >
              <Sticker item={item} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default App;
