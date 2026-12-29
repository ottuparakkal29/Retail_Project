import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bike,
  Building2,
  ChevronDown,
  LayoutDashboard,
  Leaf,
  LogOut,
  Package,
  Search,
  ShieldCheck,
  ShoppingBasket,
  User,
  X,
} from 'lucide-react';
import { NavTab, ProfileMenuKey } from '../types/store';
import { Account } from '../data/account';
import { formatRupees } from '../data/mockStoreData';

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  cartCount: number;
  cartSubtotal: number;
  onOpenCart: () => void;
  unreadNotifications: number;
  onSelectProfileMenu: (action: ProfileMenuKey) => void;
  account: Account;
  /** Shops that wait for the admin. */
  pendingApprovals: number;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'categories', label: 'Categories' },
  { id: 'shops', label: 'Shops' },
];

export function Navbar({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  cartCount,
  cartSubtotal,
  onOpenCart,
  unreadNotifications,
  onSelectProfileMenu,
  account,
  pendingApprovals,
}: NavbarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [dropdownOpen]);

  function handleMenuClick(action: ProfileMenuKey) {
    setDropdownOpen(false);
    onSelectProfileMenu(action);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white">
      <div className="mx-auto max-w-[1320px] px-4 lg:px-5">
        {/* Main Header Row */}
        <div className="flex h-16 items-center justify-between gap-3 md:gap-6">
          {/* Left: Brand Logo Mark + Location Pill */}
          <div className="flex min-w-0 shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectTab('home')}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16A34A]"
              aria-label="FreshCart Home"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#15803D] text-white shadow-sm">
                <Leaf className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-display text-xl font-bold tracking-tight text-[#111827]">
                FreshCart
              </span>
            </button>

          </div>

          {/* Center (Desktop): Search Bar + Navigation Tabs */}
          <div className="hidden min-w-0 flex-1 items-center justify-center gap-5 lg:flex">
            <div className="relative w-full max-w-md">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B5563]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search vegetables, rice, spices..."
                aria-label="Search vegetables, rice or spices"
                className="h-10 w-full rounded-full border border-[#E5E7EB] bg-[#FAFAF9] pl-10 pr-9 text-sm text-[#111827] placeholder:text-[#6B7280] transition-colors focus:border-[#16A34A] focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#4B5563] hover:bg-[#E5E7EB] hover:text-[#111827]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <nav className="flex shrink-0 items-center gap-5" aria-label="Primary">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`relative whitespace-nowrap py-2 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'text-[#15803D]'
                        : 'text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    {item.label}
                    {isActive && (
                      <span
                        className="absolute inset-x-0 -bottom-[14px] h-0.5 rounded-full bg-[#15803D]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Cart Button + Profile Avatar Dropdown */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart with ${cartCount} items totaling ${formatRupees(cartSubtotal)}`}
              className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#15803D] px-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#166534] active:scale-[0.98]"
            >
              <span className="relative flex items-center">
                <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F0FDF4] px-1.5 text-xs font-bold tabular-nums text-[#15803D]">
                {cartCount}
              </span>
              <span className="hidden tabular-nums sm:inline">
                {formatRupees(cartSubtotal)}
              </span>
            </button>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen((open) => !open)}
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
                className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E5E7EB] bg-white pl-1.5 pr-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-[#BBF7D0] hover:bg-[#F0FDF4]"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ECFDF5] text-xs font-bold text-[#15803D]">
                  {account.avatarUrl ? (
                    <img
                      src={account.avatarUrl}
                      alt=""
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : account.name.trim() ? (
                    [...account.name.trim()][0].toUpperCase()
                  ) : (
                    <User className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-[#4B5563] transition-transform duration-150 ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {dropdownOpen && (
                <div
                  role="menu"
                  aria-label="Profile dropdown menu"
                  className="animate-sheet-up absolute right-0 mt-2.5 w-64 origin-top-right overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white py-2 shadow-xl"
                >
                  <div className="border-b border-[#E5E7EB] px-4 py-2.5">
                    <p className="truncate text-sm font-semibold text-[#111827]">
                      {account.name || 'Your account'}
                    </p>
                    <p className="truncate text-xs text-[#4B5563]">
                      {account.email}
                    </p>
                  </div>

                  <div className="py-1.5">
                    {account.role === 'admin' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleMenuClick('approvals')}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                      >
                        <span className="flex items-center gap-3">
                          <ShieldCheck className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                          <span>Approvals</span>
                        </span>
                        {pendingApprovals > 0 && (
                          <span
                            aria-label={`${pendingApprovals} waiting`}
                            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B45309] px-1.5 text-[11px] font-bold tabular-nums text-white"
                          >
                            {pendingApprovals}
                          </span>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuClick('orders')}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                    >
                      <Package className="h-4 w-4 text-[#4B5563]" aria-hidden="true" />
                      <span>My Orders</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuClick('notification')}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                    >
                      <span className="flex items-center gap-3">
                        <Bell className="h-4 w-4 text-[#4B5563]" aria-hidden="true" />
                        <span>Notification</span>
                      </span>
                      {unreadNotifications > 0 && (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#15803D] px-1.5 text-[11px] font-bold tabular-nums text-white">
                          {unreadNotifications}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuClick('deliveryman')}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                    >
                      <span className="flex items-center gap-3">
                        <Bike className="h-4 w-4 text-[#4B5563]" aria-hidden="true" />
                        <span>Deliveryman</span>
                      </span>
                      <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-medium text-[#15803D]">
                        Partner Mode
                      </span>
                    </button>

                    {account.role !== 'admin' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuClick('dashboard')}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                    >
                      <LayoutDashboard
                        className="h-4 w-4 text-[#4B5563]"
                        aria-hidden="true"
                      />
                      <span>Dashboard</span>
                    </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuClick('profile')}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                    >
                      <User className="h-4 w-4 text-[#4B5563]" aria-hidden="true" />
                      <span>My Profile</span>
                    </button>

                    {account.role === 'business' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleMenuClick('business')}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-[#111827] transition-colors hover:bg-[#F0FDF4]"
                    >
                      <Building2 className="h-4 w-4 text-[#4B5563]" aria-hidden="true" />
                      <span>Business Profile</span>
                    </button>
                    )}
                  </div>

                  <div className="my-1 h-px bg-[#E5E7EB]" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleMenuClick('logout')}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEF2F2]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile / Tablet Compact Search + Tabs Row */}
        <div className="flex flex-col gap-2.5 pb-3 lg:hidden">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B5563]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search vegetables, rice, spices..."
              aria-label="Search groceries"
              className="h-10 w-full rounded-full border border-[#E5E7EB] bg-[#FAFAF9] pl-10 pr-9 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#16A34A] focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#4B5563]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <nav className="flex items-center gap-5" aria-label="Mobile sections">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`relative whitespace-nowrap pb-1 text-sm font-semibold transition-colors ${
                      isActive ? 'text-[#15803D]' : 'text-[#4B5563]'
                    }`}
                  >
                    {item.label}
                    {isActive && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#15803D]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

          </div>
        </div>
      </div>
    </header>
  );
}
