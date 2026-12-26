import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Bike,
  CheckCheck,
  LayoutDashboard,
  MapPin,
  Package,
  Store,
  User,
  X,
} from 'lucide-react';
import {
  NotificationItem,
  OrderRecord,
  ProfileMenuKey,
} from '../types/store';
import {
  DELIVERY_JOBS,
  SHOPS,
  USER_PROFILE,
  formatRupees,
} from '../data/mockStoreData';

interface ProfileActionModalProps {
  activePanel: Exclude<ProfileMenuKey, 'logout'> | null;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  recentOrders: OrderRecord[];
}

export function ProfileActionModal({
  activePanel,
  onClose,
  notifications,
  onMarkAllRead,
  recentOrders,
}: ProfileActionModalProps) {
  const [partnerOnline, setPartnerOnline] = useState(true);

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

  const panelTitle: Record<Exclude<ProfileMenuKey, 'logout'>, string> = {
    notification: 'Notifications',
    deliveryman: 'Delivery Partner Mode',
    dashboard: 'Store Dashboard',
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
            {activePanel === 'deliveryman' && (
              <Bike className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            )}
            {activePanel === 'dashboard' && (
              <LayoutDashboard
                className="h-5 w-5 text-[#15803D]"
                aria-hidden="true"
              />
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

          {activePanel === 'deliveryman' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] p-4">
                <div>
                  <p className="text-sm font-semibold text-[#111827]">
                    Thrissur Partner Shift
                  </p>
                  <p className="text-xs text-[#4B5563]">
                    {partnerOnline
                      ? 'Accepting local pickups within 3 km'
                      : 'Shift paused — no new dispatch alerts'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPartnerOnline((prev) => !prev)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    partnerOnline
                      ? 'bg-[#15803D] text-white'
                      : 'border border-[#E5E7EB] bg-white text-[#4B5563]'
                  }`}
                >
                  {partnerOnline ? 'Online' : 'Offline'}
                </button>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[#4B5563]">
                  Active Local Pickups
                </h3>
                {DELIVERY_JOBS.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-xl border border-[#E5E7EB] bg-white p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111827]">
                        {job.shopName}
                      </span>
                      <span className="text-xs font-bold tabular-nums text-[#15803D]">
                        {formatRupees(job.payout)}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#4B5563]">
                      <MapPin className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                      {job.dropArea} · {job.distanceKm} km · {job.itemsCount}{' '}
                      items
                    </p>
                    <div className="mt-2.5 flex items-center justify-between border-t border-[#E5E7EB] pt-2 text-[11px]">
                      <span className="font-mono text-[#6B7280]">{job.id}</span>
                      <span className="font-semibold text-[#14532D]">
                        {job.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activePanel === 'dashboard' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] p-3.5">
                  <p className="text-xs text-[#4B5563]">Today’s Orders</p>
                  <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#111827]">
                    {42 + recentOrders.length}
                  </p>
                </div>
                <div className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] p-3.5">
                  <p className="text-xs text-[#14532D]">Avg. Delivery ETA</p>
                  <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[#15803D]">
                    22m
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2.5 text-xs font-semibold text-[#4B5563]">
                  Store Overview
                </h3>
                <ul className="space-y-2">
                  {SHOPS.map((shop) => (
                    <li
                      key={shop.id}
                      className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Store
                          className="h-4 w-4 shrink-0 text-[#15803D]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#111827]">
                            {shop.name}
                          </p>
                          <p className="truncate text-xs text-[#4B5563]">
                            {shop.neighborhood} · Open till {shop.openUntil}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-[#15803D]">
                        {shop.rating.toFixed(1)} ★
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {recentOrders.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#4B5563]">
                    Orders Placed This Session
                  </h3>
                  <ul className="space-y-2">
                    {recentOrders.map((ord) => (
                      <li
                        key={ord.orderId}
                        className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-xs"
                      >
                        <span className="flex items-center gap-2 font-medium text-[#111827]">
                          <Package className="h-3.5 w-3.5 text-[#15803D]" />
                          #{ord.orderId} · OTP {ord.otp}
                        </span>
                        <span className="font-bold tabular-nums text-[#15803D]">
                          {formatRupees(ord.grandTotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activePanel === 'profile' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] font-display text-xl font-bold text-[#15803D]">
                  {USER_PROFILE.initials}
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-base font-bold text-[#111827]">
                    {USER_PROFILE.name}
                    <BadgeCheck
                      className="h-4 w-4 text-[#15803D]"
                      aria-label="Verified member"
                    />
                  </p>
                  <p className="text-xs text-[#4B5563]">
                    Member since {USER_PROFILE.memberSince} ·{' '}
                    {USER_PROFILE.savedOrdersCount + recentOrders.length} orders
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] px-4 text-sm">
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Phone</p>
                  <p className="font-medium tabular-nums text-[#111827]">
                    {USER_PROFILE.phone}
                  </p>
                </div>
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Email</p>
                  <p className="font-medium text-[#111827]">
                    {USER_PROFILE.email}
                  </p>
                </div>
                <div className="py-3">
                  <p className="text-xs text-[#6B7280]">Default Delivery Address</p>
                  <p className="font-medium text-[#111827]">
                    {USER_PROFILE.address}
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
