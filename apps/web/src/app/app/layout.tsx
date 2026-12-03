'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, Layers, LogOut, CheckCheck } from 'lucide-react';
import type { NotificationDTO } from '@pmt/shared';
import { AuthProvider, useAuth } from '@/components/auth/AuthContext';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { apiRequest } from '@/lib/api';
import { getSocket } from '@/lib/socket';

function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadNotifications() {
      try {
        const res = await apiRequest<{ unreadCount: number; items: NotificationDTO[] }>(
          '/api/v1/notifications?limit=15'
        );
        if (active) {
          setUnreadCount(res.data.unreadCount);
          setNotifications(res.data.items);
        }
      } catch {
        // ignore transient error
      }
    }

    void loadNotifications();

    const socket = getSocket();
    const handleNewNotification = (dto: NotificationDTO) => {
      setNotifications((prev) => [dto, ...prev].slice(0, 20));
      setUnreadCount((c) => c + 1);
    };

    socket?.on('notification_new', handleNewNotification);
    return () => {
      active = false;
      socket?.off('notification_new', handleNewNotification);
    };
  }, [user]);

  async function markAllRead() {
    await apiRequest('/api/v1/notifications/read-all', { method: 'PATCH' });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f6fb] text-slate-600 dark:bg-slate-950 dark:text-slate-400">
        Loading secure workspace...
      </div>
    );
  }

  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <Link
            href="/app"
            className="flex shrink-0 items-center gap-2 text-base font-bold text-slate-900 dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>KanbanFlow</span>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ThemeToggle />

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">All caught up!</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-xl p-2.5 text-xs ${
                            n.isRead
                              ? 'bg-slate-50 text-slate-600 dark:bg-slate-950/40 dark:text-slate-400'
                              : 'bg-indigo-50 text-slate-900 dark:bg-indigo-500/10 dark:text-slate-200'
                          }`}
                        >
                          <p className="font-semibold capitalize">{n.type.replace(/_/g, ' ')}</p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                            {String(
                              n.payload.taskTitle ??
                                n.payload.projectName ??
                                'New workspace update'
                            )}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span
                title={`${user.name} (${user.email})`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800 dark:bg-indigo-600/30 dark:text-indigo-200"
              >
                {initials}
              </span>
              <div className="hidden text-left md:block">
                <p className="text-xs font-semibold leading-tight text-slate-900 dark:text-white">
                  {user.name}
                </p>
                <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace('/login');
              }}
              aria-label="Sign Out"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-rose-300 hover:text-rose-700 sm:px-3 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main>{children}</main>
    </div>
  );
}

export default function ProtectedAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AppShell>{children}</AppShell>
    </AuthProvider>
  );
}
