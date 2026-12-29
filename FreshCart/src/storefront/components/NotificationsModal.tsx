import { useEffect } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';

import { NotificationItem } from '../types/store';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
}

export function NotificationsModal({
  open,
  onClose,
  notifications,
  onMarkAllRead,
}: NotificationsModalProps) {
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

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
            <Bell className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            <h2 id="profile-panel-title" className="font-display text-lg font-bold text-[#111827]">
              Notifications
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
                    notif.read ? 'border-[#E5E7EB] bg-white' : 'border-[#BBF7D0] bg-[#F0FDF4]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-[#111827]">{notif.title}</p>
                    <span className="shrink-0 text-[11px] text-[#6B7280]">{notif.timeAgo}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">{notif.message}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
