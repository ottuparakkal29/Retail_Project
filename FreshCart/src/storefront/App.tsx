import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  BadgeCheck,
  Leaf,
  MapPin,
  Store,
  RotateCcw,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { customerStatus, formatOrderTime, loadCustomerOrders, Order, watchOrders } from '@/lib/orders';
import {
  CartItem,
  Catalog,
  NavTab,
  NotificationItem,
  Product,
  ProfileMenuKey,
  ProfilePanel,
  Shop,
} from './types/store';
import { Account, loadAccount, signOut } from './data/account';
import { useAddressBook } from './data/useAddressBook';
import { errorMessage } from '@/inventory/api';
import { loadCatalog } from './data/catalog';
import { HERO_IMAGE_URL } from './data/mockStoreData';
import { AccountModal } from './components/AccountModal';
import { Navbar } from './components/Navbar';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawerModal } from './components/CartDrawerModal';
import { MyOrdersPage } from './components/MyOrdersPage';
import { ProfileActionModal } from './components/ProfileActionModal';
import { ToastBanner, ToastMessage } from './components/ToastBanner';

const ALL_CATEGORIES = 'all';
const EMPTY_CATALOG: Catalog = { products: [], shops: [] };
const CART_STORAGE_KEY = 'freshcart_cart_v1';
const READ_UPDATES_KEY = 'freshcart_read_updates_v1';

type SortOption = 'featured' | 'price-asc' | 'price-desc';

function loadInitialCart(): CartItem[] {
  try {
    const saved = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.productId === 'string' &&
        typeof item.variantId === 'string' &&
        typeof item.quantity === 'number' &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

function loadReadUpdates(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(READ_UPDATES_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function findVariant(catalog: Catalog, productId: string, variantId: string) {
  const product = catalog.products.find((p) => p.id === productId);
  const variant = product?.variants.find((v) => v.id === variantId);
  return product && variant ? { product, variant } : undefined;
}

interface AppProps {
  /** Navigate to an app route (e.g. '/delivery'); provided by the native host. */
  onNavigate?: (path: string) => void;
}

export default function App({ onNavigate }: AppProps = {}) {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORIES);
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [shopFilter, setShopFilter] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Per-product selected weight variant on the grid cards
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  // Live products; null until the first load finishes
  const [loadedCatalog, setLoadedCatalog] = useState<Catalog | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const catalog = loadedCatalog ?? EMPTY_CATALOG;

  // Global cart state
  const [cartItems, setCartItems] = useState<CartItem[]>(loadInitialCart);
  const [cartOpen, setCartOpen] = useState(false);

  // Quick-view modal state
  const [quickViewState, setQuickViewState] = useState<{
    product: Product;
    variantId: string;
  } | null>(null);

  // Account, its orders, and which order updates have been read
  const [session, setSession] = useState<{ userId: string; email: string } | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const addressBook = useAddressBook(account);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [signInReason, setSignInReason] = useState<string | null>(null);
  const [readUpdates, setReadUpdates] = useState<string[]>(loadReadUpdates);
  const [activeProfilePanel, setActiveProfilePanel] = useState<ProfilePanel | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);

  // Floating toast banner
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Section refs for smooth tab scrolling
  const homeRef = useRef<HTMLDivElement>(null);
  const categoriesRef = useRef<HTMLElement>(null);
  const storeRef = useRef<HTMLElement>(null);

  const refreshCatalog = useCallback(async () => {
    try {
      const next = await loadCatalog();
      setLoadedCatalog(next);
      setLoadFailed(false);
      // Drop items that are gone or sold out, and never keep more than is in stock.
      setCartItems((prev) =>
        prev.flatMap((item) => {
          const stock = findVariant(next, item.productId, item.variantId)?.variant.stock ?? 0;
          return stock > 0 ? [{ ...item, quantity: Math.min(item.quantity, stock) }] : [];
        })
      );
    } catch {
      // Keeps showing products that already loaded.
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    window.addEventListener('focus', refreshCatalog);
    return () => window.removeEventListener('focus', refreshCatalog);
  }, [refreshCatalog]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      const user = next?.user;
      // Keeps the same object while the same person stays signed in.
      setSession((prev) =>
        prev?.userId === user?.id
          ? prev
          : user
            ? { userId: user.id, email: user.email ?? '' }
            : null
      );
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setAccount(null);
    setOrders(null);
    if (!session) return;
    let cancelled = false;
    loadAccount(session.userId, session.email).then(
      (loaded) => {
        if (cancelled) return;
        setAccount(loaded);
        setSignInReason(null);
      },
      (error) => {
        if (cancelled) return;
        // Signing in again then tries again.
        setSession(null);
        showToast(errorMessage(error), 'info');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [session]);

  const accountId = account?.id;
  const currentAccountId = useRef(accountId);
  currentAccountId.current = accountId;
  const refreshOrders = useCallback(async () => {
    if (!accountId) return;
    try {
      const loaded = await loadCustomerOrders(accountId);
      // Someone else may have signed in meanwhile.
      if (currentAccountId.current === accountId) setOrders(loaded);
    } catch {
      // Keeps showing the orders that already loaded; the next check tries again.
    }
  }, [accountId]);

  useEffect(() => {
    if (!accountId) return;
    void refreshOrders();
    return watchOrders('customer_id', accountId, refreshOrders);
  }, [accountId, refreshOrders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function showToast(text: string, tone: 'success' | 'info' = 'success') {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }

  function handleSelectTab(tab: NavTab) {
    setActiveTab(tab);
    if (tab === 'home') {
      homeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (tab === 'categories') {
      categoriesRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    } else if (tab === 'shops') {
      storeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleSelectVariant(productId: string, variantId: string) {
    setSelectedVariants((prev) => ({ ...prev, [productId]: variantId }));
  }

  function getQuantityInCart(productId: string, variantId: string): number {
    const found = cartItems.find(
      (item) => item.productId === productId && item.variantId === variantId
    );
    return found ? found.quantity : 0;
  }

  function handleAddToCart(
    productId: string,
    variantId: string,
    quantityToAdd = 1
  ) {
    const found = findVariant(catalog, productId, variantId);
    if (!found) return;
    const { product, variant } = found;
    const quantity = Math.min(
      quantityToAdd,
      variant.stock - getQuantityInCart(productId, variantId)
    );
    if (quantity <= 0) {
      showToast(`Only ${variant.stock} of ${product.name} (${variant.label}) in stock`, 'info');
      return;
    }

    setCartItems((prev) => {
      const idx = prev.findIndex(
        (item) => item.productId === productId && item.variantId === variantId
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: next[idx].quantity + quantity,
        };
        return next;
      }
      return [...prev, { productId, variantId, quantity }];
    });

    const qtyLabel = quantity > 1 ? `${quantity} × ` : '';
    showToast(`Added ${qtyLabel}${product.name} (${variant.label}) to cart`);
  }

  function handleUpdateQuantity(
    productId: string,
    variantId: string,
    delta: number
  ) {
    const stock = findVariant(catalog, productId, variantId)?.variant.stock ?? 0;
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.productId === productId && item.variantId === variantId
            ? { ...item, quantity: Math.min(stock, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function handleRemoveItem(productId: string, variantId: string) {
    const product = catalog.products.find((p) => p.id === productId);
    setCartItems((prev) =>
      prev.filter(
        (item) => !(item.productId === productId && item.variantId === variantId)
      )
    );
    if (product) {
      showToast(`Removed ${product.name} from cart`, 'info');
    }
  }

  function handleClearCart() {
    setCartItems([]);
    showToast('Cleared all items from your cart', 'info');
  }

  function handleResetFilters() {
    setSearchQuery('');
    setSelectedCategory(ALL_CATEGORIES);
    setSortBy('featured');
    setShopFilter(null);
  }

  function handleSelectProfileMenu(action: ProfileMenuKey) {
    if (action === 'logout') {
      signOut();
      showToast('You are signed out', 'info');
      return;
    }
    if (action === 'login') {
      // The bag is kept on this device, so it is still there after signing in.
      onNavigate?.('/login');
      return;
    }
    if (action === 'deliveryman') {
      onNavigate?.('/delivery');
      return;
    }
    if (action === 'dashboard') {
      onNavigate?.('/inventory');
      return;
    }
    if (!account) {
      setSignInReason('Sign in to see your account and orders.');
      return;
    }
    if (action === 'orders') setOrdersOpen(true);
    else setActiveProfilePanel(action);
  }

  const closeOrders = useCallback(() => setOrdersOpen(false), []);

  function handleMarkAllNotificationsRead() {
    const read = notifications.map((n) => n.id);
    setReadUpdates(read);
    try {
      window.localStorage.setItem(READ_UPDATES_KEY, JSON.stringify(read));
    } catch {
      // Ignore storage quota errors
    }
    showToast('All notifications marked as read');
  }

  function openCart() {
    // The message would cover the checkout button on a phone.
    setToast(null);
    setCartOpen(true);
  }

  function handleOrdered() {
    setCartItems([]);
    void refreshOrders();
    void refreshCatalog();
  }

  // One notification per order, for its latest step.
  const notifications = useMemo<NotificationItem[]>(
    () =>
      (orders ?? [])
        .filter((order) => order.status !== 'pending' && order.status !== 'cancelled')
        .map((order) => {
          const id = `${order.id}:${order.status}`;
          const { label, detail } = customerStatus(order);
          return {
            id,
            title: `${label} · ${order.order_number}`,
            message: detail,
            timeAgo: formatOrderTime(order.updated_at),
            read: readUpdates.includes(id),
          };
        }),
    [orders, readUpdates]
  );

  const cartSummary = useMemo(() => {
    let count = 0;
    let subtotal = 0;
    for (const item of cartItems) {
      const found = findVariant(catalog, item.productId, item.variantId);
      if (found) {
        count += item.quantity;
        subtotal += found.variant.price * item.quantity;
      }
    }
    return { count, subtotal };
  }, [cartItems, catalog]);

  // Free delivery is counted for each shop on its own.
  const quickViewShopTotal = catalog.products
    .filter((product) => product.shopId === quickViewState?.product.shopId)
    .flatMap((product) => product.variants)
    .reduce(
      (sum, variant) =>
        sum + variant.price * (cartItems.find((i) => i.variantId === variant.id)?.quantity ?? 0),
      0
    );

  const shopById = useMemo(
    () => new Map<string, Shop>(catalog.shops.map((shop) => [shop.id, shop])),
    [catalog]
  );
  const categories = useMemo(
    () => [...new Set(catalog.products.map((p) => p.category))].sort(),
    [catalog]
  );
  // The shop named above the products: the chosen one, or the only one.
  const headingShop = shopFilter
    ? shopById.get(shopFilter)
    : catalog.shops.length === 1
      ? catalog.shops[0]
      : undefined;

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = catalog.products.filter((product) => {
      const shop = shopById.get(product.shopId);

      if (shopFilter && product.shopId !== shopFilter) return false;

      if (
        selectedCategory !== ALL_CATEGORIES &&
        product.category !== selectedCategory
      ) {
        return false;
      }

      if (!query) return true;

      return (
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        (shop?.name ?? '').toLowerCase().includes(query) ||
        (shop?.district ?? '').toLowerCase().includes(query) ||
        (product.description ?? '').toLowerCase().includes(query)
      );
    });

    if (sortBy === 'featured') return list;

    return [...list].sort((a, b) => {
      const varA =
        a.variants.find((v) => v.id === selectedVariants[a.id]) ??
        a.variants[a.defaultVariantIndex] ??
        a.variants[0];
      const varB =
        b.variants.find((v) => v.id === selectedVariants[b.id]) ??
        b.variants[b.defaultVariantIndex] ??
        b.variants[0];

      return sortBy === 'price-asc' ? varA.price - varB.price : varB.price - varA.price;
    });
  }, [catalog, shopById, searchQuery, selectedCategory, sortBy, selectedVariants, shopFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== ALL_CATEGORIES ||
    sortBy !== 'featured' ||
    shopFilter !== null;

  const activeCategoryLabel = selectedCategory === ALL_CATEGORIES ? null : selectedCategory;

  return (
    <div
      ref={homeRef}
      className="flex min-h-screen flex-col bg-[#FAFAF9] text-[#111827]"
    >
      {/* Sticky Top Header Bar */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        cartCount={cartSummary.count}
        cartSubtotal={cartSummary.subtotal}
        onOpenCart={openCart}
        unreadNotifications={unreadNotifications}
        onSelectProfileMenu={handleSelectProfileMenu}
        account={account}
      />

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-16 pt-4 lg:px-5 lg:pt-5">
        {/* Refined Architectural Hero Banner */}
        <section
          aria-label="FreshCart Storefront Banner"
          className="relative isolate overflow-hidden rounded-3xl border border-[#E3EFE3] bg-[#F9FBF4] shadow-[0_18px_40px_-28px_rgba(20,83,45,0.35)]"
        >
          {/* Artwork: full-bleed behind the copy on tablet/desktop; a bottom band on phones */}
          <div className="absolute inset-x-0 bottom-0 -z-10 h-[250px] sm:h-[320px] md:inset-0 md:h-auto">
            {!heroImgFailed ? (
              <img
                src={HERO_IMAGE_URL}
                alt="Shopping cart filled with fresh vegetables, fruit, bread and milk beside FreshCart grocery bags"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover object-[92%_bottom] md:object-[right_65%]"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#F0FDF4] to-[#DCFCE7]" aria-hidden="true" />
            )}
            {/* Phones (< 768px): melt the top edge of the artwork into the card */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#F9FBF4] to-transparent md:hidden"
              aria-hidden="true"
            />
            {/* Tablet: soft wash so copy stays crisp where it meets the cart */}
            <div
              className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-[#F9FBF4]/90 via-[#F9FBF4]/55 to-transparent md:block lg:hidden"
              aria-hidden="true"
            />
          </div>

          {/* Copy */}
          <div className="flex flex-col px-5 pb-[226px] pt-6 sm:px-8 sm:pb-[300px] sm:pt-8 md:min-h-[400px] md:w-[54%] md:justify-center md:px-9 md:py-10 lg:min-h-[440px] lg:w-[52%] lg:px-12 xl:px-14">
            <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-white/80 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#15803D] backdrop-blur-sm sm:text-xs">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              Fresh from your local shops
            </p>

            <h1 className="mt-3.5 max-w-[560px] font-display text-[clamp(1.75rem,4.2vw,3rem)] font-bold leading-[1.08] tracking-tight text-[#0F172A] [text-wrap:balance]">
              Farm-Fresh Groceries,{' '}
              <span className="text-[#15803D]">Selected Daily</span> &amp;
              Delivered Fast.
            </h1>

            <p className="mt-3 max-w-[460px] text-sm leading-relaxed text-[#475569] sm:text-[15px] md:max-w-[400px] lg:max-w-[460px]">
              Verified pack weights, transparent per-kg pricing, and live store
              stock from trusted local shops, delivered to your doorstep.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-6 sm:gap-3">
              <button
                type="button"
                onClick={() => handleSelectTab('shops')}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-6 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(21,128,61,0.7)] transition-all hover:-translate-y-px hover:bg-[#166534] active:translate-y-0 active:scale-[0.99]"
              >
                Shop Now
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('categories')}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-[#D1E7D6] bg-white/90 px-6 text-sm font-semibold text-[#14532D] backdrop-blur-sm transition-colors hover:border-[#15803D] hover:bg-white active:scale-[0.99]"
              >
                Browse Categories
              </button>
            </div>

            <ul className="mt-5 flex flex-wrap items-center gap-2 sm:mt-7">
              {['Free delivery above ₹299', 'Cash on delivery', 'Collect from shop'].map(
                (item) => (
                  <li
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-2.5 py-1 text-[11px] font-medium text-[#334155] ring-1 ring-[#E2E8F0] backdrop-blur-sm sm:text-xs"
                  >
                    <BadgeCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                    {item}
                  </li>
                )
              )}
            </ul>
          </div>
        </section>

        {/* Horizontal Category Filter Strip */}
        <section
          ref={categoriesRef}
          id="categories"
          aria-label="Grocery Categories"
          className="scroll-mt-24 pt-7"
        >
          <div
            className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
            role="tablist"
            aria-label="Filter products by category"
          >
            {[ALL_CATEGORIES, ...categories].map((category) => {
              const isSelected = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(category)}
                  className={`shrink-0 whitespace-nowrap rounded-lg border px-3.5 py-2 text-[13px] font-medium transition-colors ${
                    isSelected
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#BBF7D0] hover:bg-[#F0FDF4] hover:text-[#14532D]'
                  }`}
                >
                  {category === ALL_CATEGORIES ? 'All Items' : category}
                </button>
              );
            })}
          </div>
        </section>

        {/* Shop Header + Product Grid */}
        <section
          ref={storeRef}
          id="products"
          aria-label="Products"
          className="scroll-mt-24 pt-7"
        >
          {/* Elevated Shop Storefront Masthead directly above products */}
          <div className="flex flex-col gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3.5 sm:items-center">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#14532D] font-display text-lg font-bold tracking-tight text-white"
                aria-hidden="true"
              >
                {headingShop ? (
                  headingShop.name.slice(0, 2).toUpperCase()
                ) : (
                  <Store className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
                    {headingShop?.name ?? 'All Shops'}
                  </h2>
                  {headingShop && (
                    <BadgeCheck
                      className="h-5 w-5 shrink-0 text-[#15803D]"
                      aria-label="Approved shop"
                    />
                  )}
                  {activeCategoryLabel && (
                    <span className="text-sm font-medium text-[#6B7280]">
                      / {activeCategoryLabel}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin
                      className="h-3.5 w-3.5 text-[#15803D]"
                      aria-hidden="true"
                    />
                    {headingShop
                      ? headingShop.district || 'Kerala'
                      : `${catalog.shops.length} local shops`}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Controls: Count, Sort, Reset */}
            <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0 sm:justify-end">
              <span className="text-xs font-medium tabular-nums text-[#6B7280]">
                {filteredProducts.length}{' '}
                {filteredProducts.length === 1 ? 'product' : 'products'}
              </span>

              {shopFilter && (
                <button
                  type="button"
                  onClick={() => setShopFilter(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-1 text-xs font-medium text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
                  aria-label={`Clear shop filter: ${shopById.get(shopFilter)?.name}`}
                >
                  {shopById.get(shopFilter)?.name}
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              <div className="relative flex items-center">
                <ArrowUpDown
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#4B5563]"
                  aria-hidden="true"
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort products"
                  className="h-9 cursor-pointer appearance-none rounded-lg border border-[#E5E7EB] bg-[#FAFAF9] pl-8 pr-7 text-xs font-semibold text-[#111827] transition-colors hover:border-[#BBF7D0] focus:border-[#16A34A] focus:bg-white focus:outline-none"
                >
                  <option value="featured">Sort: Featured</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#4B5563] transition-colors hover:border-[#BBF7D0] hover:text-[#15803D]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Product Grid */}
          {!loadedCatalog || catalog.products.length === 0 ? (
            <div
              className="mt-5 rounded-xl border border-[#E5E7EB] bg-white px-6 py-14 text-center text-sm text-[#4B5563]"
              role="status"
            >
              {loadedCatalog ? (
                'No products yet. Please check back soon.'
              ) : loadFailed ? (
                <>
                  <p>Products could not be loaded. Check your internet connection.</p>
                  <button
                    type="button"
                    onClick={() => void refreshCatalog()}
                    className="mt-5 rounded-xl bg-[#15803D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
                  >
                    Try Again
                  </button>
                </>
              ) : (
                'Loading products…'
              )}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D]">
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-[#111827]">
                No matching products found
              </h3>
              <p className="mt-1 max-w-sm text-sm text-[#4B5563]">
                Try clearing your search term or switching back to all
                categories.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-5 rounded-xl bg-[#15803D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
              >
                View All Products
              </button>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-4">
              {filteredProducts.map((product) => {
                const shop = shopById.get(product.shopId);
                if (!shop) return null;
                const activeVariantId =
                  selectedVariants[product.id] ??
                  product.variants[product.defaultVariantIndex]?.id ??
                  product.variants[0].id;

                return (
                  <ProductCard
                    key={product.id}
                    product={product}
                    shop={shop}
                    selectedVariantId={activeVariantId}
                    onSelectVariant={handleSelectVariant}
                    quantityInCart={getQuantityInCart(
                      product.id,
                      activeVariantId
                    )}
                    onAddToCart={(pid, vid) => handleAddToCart(pid, vid, 1)}
                    onUpdateQuantity={handleUpdateQuantity}
                    onOpenQuickView={(prod, variantId) =>
                      setQuickViewState({ product: prod, variantId })
                    }
                  />
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Minimal Quiet Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start justify-between gap-4 px-4 py-7 text-xs text-[#4B5563] sm:flex-row sm:items-center lg:px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#15803D] text-white">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="font-display text-sm font-bold text-[#111827]">
              FreshCart
            </span>
            <span aria-hidden="true">·</span>
            <span>Fresh from your local shops</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleSelectTab('categories')}
              className="font-medium hover:text-[#15803D]"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('shops')}
              className="font-medium hover:text-[#15803D]"
            >
              Shops
            </button>
            <button
              type="button"
              onClick={openCart}
              className="font-medium hover:text-[#15803D]"
            >
              Your Cart ({cartSummary.count})
            </button>
          </div>
        </div>
      </footer>

      {/* Product Quick-View Popup Modal */}
      <ProductDetailModal
        product={quickViewState?.product ?? null}
        shop={
          quickViewState
            ? (shopById.get(quickViewState.product.shopId) ?? null)
            : null
        }
        initialVariantId={quickViewState?.variantId ?? null}
        shopTotalInCart={quickViewShopTotal}
        signedIn={!!account}
        addressBook={addressBook}
        onSignIn={() => setSignInReason('Sign in to use your saved addresses.')}
        onClose={() => setQuickViewState(null)}
        onAddToCart={handleAddToCart}
        onFilterByShop={(shopId) => {
          setShopFilter(shopId);
          setSearchQuery('');
          setSelectedCategory(ALL_CATEGORIES);
          storeRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }}
      />

      {/* Full-Detail Cart Slide-Over Drawer / Mobile Bottom Sheet */}
      <CartDrawerModal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        catalog={catalog}
        cartItems={cartItems}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        account={account}
        addressBook={addressBook}
        orders={orders}
        onSignIn={() => setSignInReason('Sign in or create an account to place your order.')}
        onOrdered={handleOrdered}
        onAddItem={(productId, variantId) => {
          handleAddToCart(productId, variantId);
          // The message would cover the button at the bottom on a phone.
          setToast(null);
        }}
        onViewOrders={() => setOrdersOpen(true)}
        onCartOutdated={() => void refreshCatalog()}
      />

      {ordersOpen && account && (
        <MyOrdersPage
          orders={orders}
          catalog={catalog}
          onChanged={refreshOrders}
          onClose={closeOrders}
        />
      )}

      {/* Notifications and profile panels */}
      <ProfileActionModal
        activePanel={account ? activeProfilePanel : null}
        onClose={() => setActiveProfilePanel(null)}
        notifications={notifications}
        onMarkAllRead={handleMarkAllNotificationsRead}
        account={account}
        orders={orders}
      />

      {signInReason && !account && (
        <AccountModal reason={signInReason} onClose={() => setSignInReason(null)} />
      )}

      {/* Floating Toast Confirmation */}
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
