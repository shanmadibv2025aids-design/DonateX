import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, CircleAlert, Info, Trash2 } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocket, useSocketEvent } from '@/context/SocketContext';
import { useToast } from '@/context/ToastContext';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/dashboard.service';
import type { NotificationItem } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function NotificationPanel() {
  const { addToast } = useToast();
  const { unreadCount, setUnreadCount } = useSocket();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchNotifications(filterMode === 'unread');
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load notifications'));
    } finally {
      setLoading(false);
    }
  }, [filterMode, setUnreadCount]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useSocketEvent('notification:new', (payload) => {
    const incoming = payload as NotificationItem;
    setNotifications((prev) => {
      if (prev.some((n) => n._id === incoming._id)) return prev;
      return [incoming, ...prev];
    });
  });

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        filterMode === 'unread'
          ? prev.filter((item) => item._id !== id)
          : prev.map((item) => (item._id === id ? { ...item, isRead: true } : item))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      addToast({ variant: 'error', title: 'Action failed', description: getApiErrorMessage(err) });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) =>
        filterMode === 'unread' ? [] : prev.map((item) => ({ ...item, isRead: true }))
      );
      setUnreadCount(0);
      addToast({ variant: 'success', title: 'Notifications cleared' });
    } catch (err) {
      addToast({ variant: 'error', title: 'Action failed', description: getApiErrorMessage(err) });
    }
  };

  const handleDelete = async (item: NotificationItem) => {
    try {
      await deleteNotification(item._id);
      setNotifications((prev) => prev.filter((n) => n._id !== item._id));
      if (!item.isRead) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      addToast({ variant: 'success', title: 'Notification removed' });
    } catch (err) {
      addToast({ variant: 'error', title: 'Delete failed', description: getApiErrorMessage(err) });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-emerald-600" />
            Notifications
          </CardTitle>
          <CardDescription>
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
              : 'All caught up'}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                filterMode === 'all' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                filterMode === 'unread' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 ? (
            <Button variant="outline" size="sm" onClick={handleMarkAllRead}>
              <CheckCheck className="h-4 w-4" />
              Mark All Read
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={filterMode === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description="Alerts for donation approvals, NGO requests, and distribution milestones will appear here."
          />
        ) : (
          <div className="space-y-3">
            {notifications.map((item) => {
              const Icon =
                item.type === 'success'
                  ? CheckCircle2
                  : item.type === 'warning'
                    ? CircleAlert
                    : Info;
              const iconColor =
                item.type === 'success'
                  ? 'text-emerald-600'
                  : item.type === 'warning'
                    ? 'text-amber-600'
                    : 'text-navy-700';

              return (
                <div
                  key={item._id}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-start ${
                    item.isRead
                      ? 'border-slate-200 bg-white'
                      : 'border-emerald-200 bg-emerald-50/40'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
                    <div>
                      <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                      <p className="mt-1 text-sm text-slate-600">{item.message}</p>
                      <p className="mt-1.5 text-xs text-slate-400">
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 self-end sm:self-start">
                    {!item.isRead ? (
                      <Button variant="ghost" size="sm" onClick={() => handleMarkRead(item._id)}>
                        Mark read
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(item)}
                      aria-label="Delete notification"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-slate-400 hover:text-red-600" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
