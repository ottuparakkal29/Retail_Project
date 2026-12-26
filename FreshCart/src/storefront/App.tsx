import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  BadgeCheck,
  Clock,
  Leaf,
  MapPin,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import {
  CartItem,
  CategoryId,
  NavTab,
  NotificationItem,
  OrderRecord,
  Product,
  ProfileMenuKey,
} from './types/store';
import {
  CATEGORIES,
  HERO_IMAGE_URL,
  INITIAL_CART_ITEMS,
  INITIAL_NOTIFICATIONS,
  PRODUCTS,
  SHOPS,
  getProductById,
  getShopById,
} from './data/mockStoreData';
import { Navbar } from './components/Navbar';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawerModal } from './components/CartDrawerModal';
import { ProfileActionModal } from './components/ProfileActionModal';
import { ToastBanner, ToastMessage } from './components/ToastBanner';

const CART_STORAGE_KEY = 'freshcart_cart_v1';

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'rating';

function loadInitialCart(): CartItem[] {
  try {
    const saved = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!saved) return INITIAL_CART_ITEMS;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return INITIAL_CART_ITEMS;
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
    return INITIAL_CART_ITEMS;
  }
}

interface AppProps {
  /** Navigate to an app route (e.g. '/delivery'); provided by the native host. */
  onNavigate?: (path: string) => void;
}

export default function App({ onNavigate }: AppProps = {}) {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [shopFilter, setShopFilter] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Per-product selected weight variant on the grid cards
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(
    () => {
      const initial: Record<string, string> = {};
      for (const product of PRODUCTS) {
        const defaultVariant =
          product.variants[product.defaultVariantIndex] ?? product.variants[0];
        initial[product.id] = defaultVariant.id;
      }
      return initial;
    }
  );

  // Global cart state (pre-loaded with 2 realistic items on first visit)
  const [cartItems, setCartItems] = useState<CartItem[]>(loadInitialCart);
  const [cartOpen, setCartOpen] = useState(false);

  // Quick-view modal state
  const [quickViewState, setQuickViewState] = useState<{
    product: Product;
    variantId: string;
  } | null>(null);

  // Profile dropdown modals & notifications
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    INITIAL_NOTIFICATIONS
  );
  const [activeProfilePanel, setActiveProfilePanel] = useState<
    Exclude<ProfileMenuKey, 'logout'> | null
  >(null);
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);

  // Floating toast banner
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Section refs for smooth tab scrolling
  const homeRef = useRef<HTMLDivElement>(null);
  const categoriesRef = useRef<HTMLElement>(null);
  const storeRef = useRef<HTMLElement>(null);

  const primaryShop = SHOPS[0];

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
    const product = getProductById(productId);
    const variant = product?.variants.find((v) => v.id === variantId);

    setCartItems((prev) => {
      const idx = prev.findIndex(
        (item) => item.productId === productId && item.variantId === variantId
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: next[idx].quantity + quantityToAdd,
        };
        return next;
      }
      return [...prev, { productId, variantId, quantity: quantityToAdd }];
    });

    if (product && variant) {
      const qtyLabel = quantityToAdd > 1 ? `${quantityToAdd} × ` : '';
      showToast(`Added ${qtyLabel}${product.name} (${variant.label}) to cart`);
    }
  }

  function handleUpdateQuantity(
    productId: string,
    variantId: string,
    delta: number
  ) {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.productId === productId && item.variantId === variantId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function handleRemoveItem(productId: string, variantId: string) {
    const product = getProductById(productId);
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

  function handleRestoreSampleCart() {
    setCartItems(INITIAL_CART_ITEMS);
    showToast('Loaded sample basket (2 items)');
  }

  function handleSelectFreshPicks() {
    setSelectedCategory('organic-picks');
    setActiveTab('shops');
    storeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleResetFilters() {
    setSearchQuery('');
    setSelectedCategory('all');
    setSortBy('featured');
    setShopFilter(null);
  }

  function handleSelectProfileMenu(action: ProfileMenuKey) {
    if (action === 'logout') {
      showToast('Signed out of preview session — Ananya Menon', 'info');
      return;
    }
    if (action === 'deliveryman' && onNavigate) {
      onNavigate('/delivery');
      return;
    }
    if (action === 'dashboard' && onNavigate) {
      onNavigate('/inventory');
      return;
    }
    setActiveProfilePanel(action);
  }

  function handleMarkAllNotificationsRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    showToast('All notifications marked as read');
  }

  function handlePlaceOrder(order: OrderRecord) {
    setRecentOrders((prev) => [order, ...prev]);
    setCartItems([]);
    setNotifications((prev) => [
      {
        id: `notif-${order.orderId}`,
        title: `Order #${order.orderId} confirmed`,
        message: `Estimated arrival in ${order.eta}. Share delivery OTP ${order.otp} at doorstep.`,
        timeAgo: 'Just now',
        read: false,
        type: 'order',
      },
      ...prev,
    ]);
  }

  const cartSummary = useMemo(() => {
    let count = 0;
    let subtotal = 0;
    for (const item of cartItems) {
      const product = getProductById(item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (variant) {
        count += item.quantity;
        subtotal += variant.price * item.quantity;
      }
    }
    return { count, subtotal };
  }, [cartItems]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = PRODUCTS.filter((product) => {
      const shop = getShopById(product.shopId);

      if (shopFilter && product.shopId !== shopFilter) return false;

      if (
        selectedCategory !== 'all' &&
        !product.categories.includes(selectedCategory)
      ) {
        return false;
      }

      if (!query) return true;

      return (
        product.name.toLowerCase().includes(query) ||
        product.localSubtitle.toLowerCase().includes(query) ||
        shop.name.toLowerCase().includes(query) ||
        shop.neighborhood.toLowerCase().includes(query) ||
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

      if (sortBy === 'price-asc') return varA.price - varB.price;
      if (sortBy === 'price-desc') return varB.price - varA.price;
      return b.rating - a.rating;
    });
  }, [searchQuery, selectedCategory, sortBy, selectedVariants, shopFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'all' ||
    sortBy !== 'featured' ||
    shopFilter !== null;

  const activeCategoryLabel =
    selectedCategory === 'all'
      ? null
      : (CATEGORIES.find((c) => c.id === selectedCategory)?.label ?? null);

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
        onOpenCart={() => setCartOpen(true)}
        unreadNotifications={unreadNotifications}
        onSelectProfileMenu={handleSelectProfileMenu}
        onLocationClick={() =>
          showToast('Delivering to Ayyanthole, Thrissur in ~25 mins', 'info')
        }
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
              Thrissur Fresh Delivery · Daily Morning Harvest
            </p>

            <h1 className="mt-3.5 max-w-[560px] font-display text-[clamp(1.75rem,4.2vw,3rem)] font-bold leading-[1.08] tracking-tight text-[#0F172A] [text-wrap:balance]">
              Farm-Fresh Groceries,{' '}
              <span className="text-[#15803D]">Selected Daily</span> &amp;
              Delivered Fast.
            </h1>

            <p className="mt-3 max-w-[460px] text-sm leading-relaxed text-[#475569] sm:text-[15px] md:max-w-[400px] lg:max-w-[460px]">
              Verified pack weights, transparent per-kg pricing, and live store
              stock from trusted local shops, delivered to your doorstep in 25
              minutes.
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
                onClick={handleSelectFreshPicks}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-[#D1E7D6] bg-white/90 px-6 text-sm font-semibold text-[#14532D] backdrop-blur-sm transition-colors hover:border-[#15803D] hover:bg-white active:scale-[0.99]"
              >
                Organic Picks
              </button>
            </div>

            <ul className="mt-5 flex flex-wrap items-center gap-2 sm:mt-7">
              {['20–25 min arrival', 'Free delivery above ₹299', 'Quality checked daily'].map(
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
            {CATEGORIES.map((category) => {
              const isSelected = selectedCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(category.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg border px-3.5 py-2 text-[13px] font-medium transition-colors ${
                    isSelected
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#BBF7D0] hover:bg-[#F0FDF4] hover:text-[#14532D]'
                  }`}
                >
                  {category.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* B5 Products Shop Header + Product Grid */}
        <section
          ref={storeRef}
          id="b5-products"
          aria-label="B5 Products Catalog"
          className="scroll-mt-24 pt-7"
        >
          {/* Elevated Shop Storefront Masthead directly above products */}
          <div className="flex flex-col gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3.5 sm:items-center">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#14532D] font-display text-lg font-bold tracking-tight text-white"
                aria-hidden="true"
              >
                B5
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
                    {primaryShop.name}
                  </h2>
                  {primaryShop.verified && (
                    <BadgeCheck
                      className="h-5 w-5 shrink-0 text-[#15803D]"
                      aria-label="Verified shop"
                    />
                  )}
                  {activeCategoryLabel && (
                    <span className="text-sm font-medium text-[#6B7280]">
                      / {activeCategoryLabel}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563]">
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#111827]">
                    <Star
                      className="h-3.5 w-3.5 fill-[#D97706] text-[#D97706]"
                      aria-hidden="true"
                    />
                    {primaryShop.rating.toFixed(1)}
                    <span className="font-normal text-[#6B7280]">
                      ({primaryShop.reviewCount.toLocaleString('en-IN')})
                    </span>
                  </span>
                  <span className="text-[#D1D5DB]" aria-hidden="true">
                    •
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin
                      className="h-3.5 w-3.5 text-[#15803D]"
                      aria-hidden="true"
                    />
                    {primaryShop.neighborhood}
                  </span>
                  <span className="text-[#D1D5DB]" aria-hidden="true">
                    •
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock
                      className="h-3.5 w-3.5 text-[#15803D]"
                      aria-hidden="true"
                    />
                    {primaryShop.deliveryEta}
                  </span>
                  <span className="hidden text-[#D1D5DB] sm:inline" aria-hidden="true">
                    •
                  </span>
                  <span className="hidden sm:inline">
                    Open till {primaryShop.openUntil}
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
                  aria-label={`Clear shop filter: ${getShopById(shopFilter).name}`}
                >
                  {getShopById(shopFilter).name}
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
                  <option value="rating">Top Rated</option>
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
          {filteredProducts.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D]">
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-[#111827]">
                No matching products found
              </h3>
              <p className="mt-1 max-w-sm text-sm text-[#4B5563]">
                Try clearing your search term or switching back to all
                categories in B5 Products.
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
                const shop = getShopById(product.shopId);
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
            <span>Featuring {primaryShop.name}, Thrissur</span>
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
              {primaryShop.name}
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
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
          quickViewState ? getShopById(quickViewState.product.shopId) : null
        }
        initialVariantId={quickViewState?.variantId ?? null}
        onClose={() => setQuickViewState(null)}
        onAddToCart={handleAddToCart}
        onFilterByShop={(shopId) => {
          setShopFilter(shopId);
          setSearchQuery('');
          setSelectedCategory('all');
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
        cartItems={cartItems}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onRestoreSampleCart={handleRestoreSampleCart}
        onPlaceOrder={handlePlaceOrder}
      />

      {/* Interactive Profile Menu Preview Panels */}
      <ProfileActionModal
        activePanel={activeProfilePanel}
        onClose={() => setActiveProfilePanel(null)}
        notifications={notifications}
        onMarkAllRead={handleMarkAllNotificationsRead}
        recentOrders={recentOrders}
      />

      {/* Floating Toast Confirmation */}
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
