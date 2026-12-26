import { useEffect } from 'react';
import { Bell, CheckCheck, Package, User, X } from 'lucide-react';

import { Order } from '@/lib/orders';

import { Account } from '../data/account';
import { NotificationItem, ProfilePanel } from '../types/store';
import { OrdersPanel } from './OrdersPanel';

interface ProfileActionModalProps {
  activePanel: ProfilePanel | null;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  account: Account | null;
  /** null until they have loaded. */
  orders: Order[] | null;
  onOrdersChanged: () => Promise<void>;
}

export function ProfileActionModal({
  activePanel,
  onClose,
  notifications,
  onMarkAllRead,
  account,
  orders,
  onOrdersChanged,
}: ProfileActionModalProps) {
  useEffect(() => {
    if (!activePanel) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activePanel, onClose]);

  if (!activePanel) return null;

  const panelTitle: Record<ProfilePanel, string> = {
    orders: 'My Orders',
    notification: 'Notifications',
    profile: 'Your Profile',
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-[#111827]/45 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-panel-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <div className="flex items-center gap-2.5">
            {activePanel === 'notification' && (
              <Bell className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            )}
            {activePanel === 'orders' && (
              <Package className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            )}
            {activePanel === 'profile' && (
              <User className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            )}
            <h2
              id="profile-panel-title"
              className="font-display text-lg font-bold text-[#111827]"
            >
              {panelTitle[activePanel]}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5E7EB] text-[#4B5563] transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {activePanel === 'notification' && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium text-[#4B5563]">
                  {unreadCount} unread {unreadCount === 1 ? 'update' : 'updates'}
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] hover:underline"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark all read
                  </button>
                )}
              </div>

              {notifications.length === 0 && (
                <p className="py-6 text-center text-sm text-[#4B5563]">No notifications yet.</p>
              )}

              <ul className="space-y-2.5">
                {notifications.map((notif) => (
                  <li
                    key={notif.id}
                    className={`rounded-xl border p-3.5 ${
                      notif.read
                        ? 'border-[#E5E7EB] bg-white'
                        : 'border-[#BBF7D0] bg-[#F0FDF4]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[#111827]">
                        {notif.title}
                      </p>
                      <span className="shrink-0 text-[11px] text-[#6B7280]">
                        {notif.timeAgo}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
                      {notif.message}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activePanel === 'orders' && <OrdersPanel orders={orders} onChanged={onOrdersChanged} />}

          {activePanel === 'profile' && account && (
            <div className="space-y-4">
              <div className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] px-4 text-sm">
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Name</p>
                  <p className="font-medium text-[#111827]">{account.name || 'Not added'}</p>
                </div>
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Phone</p>
                  <p className="font-medium tabular-nums text-[#111827]">
                    {account.phone || 'Not added'}
                  </p>
                </div>
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Email</p>
                  <p className="font-medium text-[#111827]">
                    {account.email}
                  </p>
                </div>
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Last delivery address</p>
                  <p className="font-medium text-[#111827]">
                    {orders?.find((order) => order.delivery_address)?.delivery_address ||
                      account.address ||
                      'Not added'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
