import React, { useEffect } from 'react';
import {
  Banknote,
  Bike,
  BookOpen,
  Building2,
  CalendarCheck,
  ChartLine,
  ClipboardList,
  HandCoins,
  LogOut,
  Menu,
  Package,
  PackageOpen,
  PlusSquare,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { ActiveTab } from '../types/inventory';

const NAV_ITEMS: { id: ActiveTab; label: string; Icon: typeof Package }[] = [
  { id: 'inventory', label: 'Inventory', Icon: Package },
  { id: 'create', label: 'Create Product', Icon: PlusSquare },
  { id: 'purchases', label: 'Purchases', Icon: Truck },
  { id: 'repacking', label: 'Repacking', Icon: PackageOpen },
  { id: 'expenses', label: 'Expenses', Icon: Wallet },
  { id: 'billing', label: 'Billing', Icon: ReceiptText },
  { id: 'credit', label: 'Customer Credit', Icon: HandCoins },
  { id: 'cash', label: 'Cash Book', Icon: Banknote },
  { id: 'orders', label: 'Orders', Icon: ShoppingBag },
  { id: 'returns', label: 'Returns', Icon: RotateCcw },
  { id: 'delivery', label: 'Delivery Team', Icon: Bike },
  { id: 'attendance', label: 'Attendance', Icon: CalendarCheck },
  { id: 'accounting', label: 'Accounting', Icon: BookOpen },
  { id: 'analytics', label: 'Analytics', Icon: ChartLine },
  { id: 'audit', label: 'Audit & Labels', Icon: ClipboardList },
  { id: 'profile', label: 'Business Profile', Icon: Building2 },
];

interface SidebarProps {
  activeTab: ActiveTab;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  onSelectTab: (tab: ActiveTab) => void;
  shopName: string;
  newOrderCount: number;
  newReturnCount: number;
  onSignOut: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  mobileOpen,
  onMobileOpenChange,
  onSelectTab,
  shopName,
  newOrderCount,
  newReturnCount,
  onSignOut,
}) => {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onMobileOpenChange(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onMobileOpenChange]);

  const brand = (
    <button
      type="button"
      onClick={() => onSelectTab('inventory')}
      className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
    >
      Fresh<span className="text-emerald-600">Cart</span>
    </button>
  );

  const counts: Partial<Record<ActiveTab, number>> = {
    orders: newOrderCount,
    returns: newReturnCount,
  };

  const menu = (
    <>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const newCount = counts[id] ?? 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[#F0FDF4] text-emerald-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              {label}
              {newCount > 0 && (
                <span
                  aria-label={`${newCount} new`}
                  className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-700 px-1.5 text-xs font-semibold tabular-nums text-white"
                >
                  {newCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="border-t border-slate-200 p-3 space-y-2">
        <p className="truncate px-1 text-xs font-medium text-slate-600" title={shopName}>
          {shopName}
        </p>
        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop: fixed sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-60 flex-col border-r border-slate-200 bg-white no-print">
        <div className="flex h-16 shrink-0 items-center border-b border-slate-200 px-6">{brand}</div>
        {menu}
      </aside>

      {/* Mobile / tablet: slim bar that opens the sidebar as a drawer */}
      <header className="lg:hidden sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 no-print">
        <button
          type="button"
          onClick={() => onMobileOpenChange(true)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
          aria-label="Open menu"
          aria-expanded={mobileOpen}
        >
          <Menu className="h-5 w-5" />
        </button>
        {brand}
      </header>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 no-print" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-slate-900/45" onClick={() => onMobileOpenChange(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 pl-6 pr-3">
              {brand}
              <button
                type="button"
                autoFocus
                onClick={() => onMobileOpenChange(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-700 hover:bg-slate-50"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {menu}
          </aside>
        </div>
      )}
    </>
  );
};
