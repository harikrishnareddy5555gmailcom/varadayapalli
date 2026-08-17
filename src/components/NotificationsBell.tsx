import React, { useEffect, useMemo, useRef } from 'react';
import { Bell, Check, CheckCheck, Download, Loader2, Megaphone, MessageSquareWarning, Trash2, Vote, X } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { APP_RELEASE_FILENAME, downloadFile } from '@/lib/download';
import { showMobileNotification } from '@/lib/pushNotifications';
import { useVillageNotificationSettings } from '@/hooks/useVillageNotificationSettings';
import { useUserNotificationPreferences } from '@/hooks/useUserNotificationPreferences';
import { CategoryPreferences, isNotificationAllowed } from '@/lib/notificationPreferences';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  reference_id: string | null;
  action_url?: string | null;
}

const notificationPresentation = (notification: NotificationItem) => {
  const actionUrl = notification.action_url ?? '';

  if (actionUrl.startsWith('http') || actionUrl.endsWith('.apk')) {
    return { icon: <Download size={16} className="text-sky-600" />, badge: 'bg-sky-500/10 text-sky-700' };
  }

  if (actionUrl.includes('/polls')) {
    return { icon: <Vote size={16} className="text-primary" />, badge: 'bg-primary/10 text-primary' };
  }

  if (actionUrl.includes('/complaints')) {
    return { icon: <MessageSquareWarning size={16} className="text-warning" />, badge: 'bg-warning/10 text-warning' };
  }

  if (notification.type === 'announcement' || actionUrl.includes('/feed')) {
    return { icon: <Megaphone size={16} className="text-emerald-600" />, badge: 'bg-emerald-500/10 text-emerald-700' };
  }

  if (actionUrl.includes('status=')) {
    return { icon: <Megaphone size={16} className="text-emerald-600" />, badge: 'bg-emerald-500/10 text-emerald-700' };
  }

  return { icon: <Bell size={16} className="text-muted-foreground" />, badge: 'bg-muted text-muted-foreground' };
};

const isAppReleaseDownload = (actionUrl: string) =>
  /^https?:\/\//i.test(actionUrl) && (/\.apk(?:$|[?#])/i.test(actionUrl) || actionUrl.includes('/app-releases/'));

const NotificationsBell: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const latestToastIdRef = useRef<string | null>(null);
  // Refs so the realtime callback always reads latest settings without
  // needing them as useEffect deps (which caused rapid re-subscriptions).
  const notificationSettingsRef = useRef<typeof notificationSettings>(undefined);
  const userNotificationPreferencesRef = useRef<typeof userNotificationPreferences>(undefined);
  const { data: notificationSettings } = useVillageNotificationSettings();
  const { data: userNotificationPreferences } = useUserNotificationPreferences();
  // Keep refs in sync on every render (no extra re-renders caused).
  notificationSettingsRef.current = notificationSettings;
  userNotificationPreferencesRef.current = userNotificationPreferences;

  const { data: notifications = [], isLoading } = useQuery<NotificationItem[]>({
    queryKey: ['notifications', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('notifications')
        .select('id, title, message, type, is_read, created_at, reference_id, action_url')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;
      return (data ?? []) as NotificationItem[];
    },
  });

  const visibleNotifications = useMemo(() => {
    return notifications.filter((notification) => {
      const actionUrl = notification.action_url ?? '';
      if (actionUrl.includes('status=') && notificationSettings?.status_notifications_enabled === false) return false;
      if (actionUrl.includes('/feed') && !actionUrl.includes('status=') && notificationSettings?.feed_notifications_enabled === false) return false;
      if (userNotificationPreferences?.in_app_notifications_enabled === false) return false;
      return isNotificationAllowed(
        notification,
        notificationSettings?.category_preferences as CategoryPreferences | undefined,
        userNotificationPreferences?.category_preferences as CategoryPreferences | undefined,
        'inApp',
      );
    });
  }, [
    notificationSettings?.category_preferences,
    notificationSettings?.feed_notifications_enabled,
    notificationSettings?.status_notifications_enabled,
    notifications,
    userNotificationPreferences?.category_preferences,
    userNotificationPreferences?.in_app_notifications_enabled,
  ]);

  const unreadCount = useMemo(() => visibleNotifications.filter((n) => !n.is_read).length, [visibleNotifications]);

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from('notifications')
        .update({ is_read: true })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any)
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user!.id)
        .eq('is_read', false);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
  });

  const clearAllMutation = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any)
        .from('notifications')
        .delete()
        .eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
    onError: (error: Error) => toast.error(error.message || 'Could not clear notifications'),
  });

  const clearOneMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from('notifications')
        .delete()
        .eq('id', id)
        .eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', user?.id] }),
    onError: (error: Error) => toast.error(error.message || 'Could not clear notification'),
  });

  const openNotification = (notification: NotificationItem) => {
    if (!notification.is_read) {
      markReadMutation.mutate(notification.id);
    }

    if (notification.action_url) {
      if (isAppReleaseDownload(notification.action_url)) {
        void downloadFile(notification.action_url, APP_RELEASE_FILENAME);
        return;
      }

      if (/^https?:\/\//i.test(notification.action_url)) {
        window.location.assign(notification.action_url);
        return;
      }

      navigate(notification.action_url);
    }
  };

  useEffect(() => {
    if (!user) return;
    // Guard read from ref at effect-run time (not reactive — avoids re-subscription).
    if (notificationSettingsRef.current?.notification_center_enabled === false) return;

    // Clean up any existing notification channels for this user first
    try {
      const existingChannels = supabase.getChannels().filter((c) =>
        c.topic.includes(`notifications:${user.id}`)
      );
      existingChannels.forEach((c) => {
        try { supabase.removeChannel(c); } catch {}
      });
    } catch {}

    const channelName = `notifications:${user.id}:${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const channel = supabase.channel(channelName);

    try {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          // Read latest settings from refs — no stale closure values.
          const settings = notificationSettingsRef.current;
          const userPrefs = userNotificationPreferencesRef.current;

          queryClient.invalidateQueries({ queryKey: ['notifications', user.id] });

          if (payload.eventType !== 'INSERT') return;

          const incoming = payload.new as NotificationItem;
          if (!incoming?.id || latestToastIdRef.current === incoming.id) return;
          const actionUrl = incoming.action_url ?? '';
          if (actionUrl.includes('status=') && settings?.status_notifications_enabled === false) return;
          if (actionUrl.includes('/feed') && !actionUrl.includes('status=') && settings?.feed_notifications_enabled === false) return;
          if (userPrefs?.in_app_notifications_enabled === false) return;
          if (!isNotificationAllowed(
            incoming,
            settings?.category_preferences as CategoryPreferences | undefined,
            userPrefs?.category_preferences as CategoryPreferences | undefined,
            'inApp',
          )) return;

          latestToastIdRef.current = incoming.id;
          if (
            settings?.push_notifications_enabled !== false &&
            userPrefs?.push_notifications_enabled !== false &&
            isNotificationAllowed(
              incoming,
              settings?.category_preferences as CategoryPreferences | undefined,
              userPrefs?.category_preferences as CategoryPreferences | undefined,
              'push',
            )
          ) {
            void showMobileNotification({
              title: incoming.title,
              body: incoming.message,
              data: {
                action_url: incoming.action_url ?? '',
                notification_id: incoming.id,
                reference_id: incoming.reference_id ?? '',
                type: incoming.type ?? 'general',
              },
            });
          }
          toast(incoming.title, {
            description: incoming.message,
            action: incoming.action_url
              ? {
                  label: /^https?:\/\//i.test(incoming.action_url) ? 'Download' : 'Open',
                  onClick: () => openNotification(incoming),
                }
              : undefined,
          });
        }
      );

      channel.subscribe();
      channelRef.current = channel;
    } catch (err) {
      console.warn('Realtime notifications channel setup skipped:', err);
    }

    return () => {
      if (channelRef.current) {
        try { supabase.removeChannel(channelRef.current); } catch {}
        channelRef.current = null;
      }
    };
  // Only re-subscribe when the authenticated user changes.
  // Settings changes are handled via refs above — no re-subscription needed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (notificationSettings?.notification_center_enabled === false) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="relative p-2 rounded-xl text-foreground/70 hover:text-foreground hover:bg-muted transition-colors"
          aria-label="Notifications"
        >
          <Bell size={20} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold px-1 leading-none">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className="w-[min(92vw,22rem)] sm:w-80 p-0 overflow-hidden rounded-2xl"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2">
            <Bell size={15} className="text-primary" />
            <span className="font-semibold text-sm text-foreground">Notification Center</span>
            {unreadCount > 0 && (
              <span className="bg-destructive text-destructive-foreground text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {unreadCount}
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
              className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors font-medium"
            >
              {markAllReadMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : <CheckCheck size={13} />}
              {markAllReadMutation.isPending ? 'Marking...' : 'Mark all read'}
            </button>
          )}
          {visibleNotifications.length > 0 && (
            <button
              onClick={() => clearAllMutation.mutate()}
              disabled={clearAllMutation.isPending}
              className="flex items-center gap-1 text-xs text-destructive hover:text-destructive/80 transition-colors font-medium"
            >
              {clearAllMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
              Clear all
            </button>
          )}
        </div>

        <div className="max-h-[70vh] overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={20} className="animate-spin text-muted-foreground" />
            </div>
          ) : visibleNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center px-4">
              <Bell size={28} className="text-muted-foreground/40 mb-2" />
              <p className="text-sm font-medium text-muted-foreground">No notifications yet</p>
              <p className="text-xs text-muted-foreground/60 mt-0.5">New polls, complaints, and updates will appear here</p>
            </div>
          ) : (
            visibleNotifications.map((notification) => {
              const presentation = notificationPresentation(notification);

              return (
                <div
                  key={notification.id}
                  onClick={() => openNotification(notification)}
                  className={cn(
                    'w-full text-left flex items-start gap-3 px-4 py-3 border-b border-border last:border-0 transition-colors cursor-pointer',
                    notification.is_read
                      ? 'bg-background hover:bg-muted/30'
                      : 'bg-primary/5 hover:bg-primary/10'
                  )}
                >
                  <span className={cn('mt-0.5 shrink-0 rounded-full p-2', presentation.badge)}>
                    {presentation.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={cn(
                      'text-sm leading-snug truncate',
                      notification.is_read ? 'text-foreground font-normal' : 'text-foreground font-semibold'
                    )}>
                      {notification.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2 leading-relaxed">
                      {notification.message}
                    </p>
                    <p className="text-[10px] text-muted-foreground/60 mt-1">
                      {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                    </p>
                  </div>
                  {!notification.is_read && (
                    <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-2" />
                  )}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      clearOneMutation.mutate(notification.id);
                    }}
                    disabled={clearOneMutation.isPending}
                    className="mt-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    aria-label="Clear notification"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {visibleNotifications.length > 0 && (
          <div className="px-4 py-2.5 border-t border-border bg-muted/20 text-center">
            <button
              onClick={() => markAllReadMutation.mutate()}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 mx-auto"
            >
              <Check size={11} />
              {unreadCount === 0 ? 'All caught up' : `${unreadCount} unread`}
            </button>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default NotificationsBell;
