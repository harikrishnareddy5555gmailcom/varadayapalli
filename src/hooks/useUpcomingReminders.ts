import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { supabase } from '@/services/supabaseService';
import { showMobileNotification } from '@/lib/pushNotifications';
import { toast } from 'sonner';

interface UseUpcomingRemindersArgs {
  villageId?: string | null;
  userId?: string | null;
}

interface UpcomingEvent {
  id: string;
  title: string;
  event_date: string;
  location_tag?: string | null;
}

interface UpcomingGame {
  id: string;
  title: string;
  game_type: string;
  festival_date?: string | null;
  venue?: string | null;
  status: string;
}

function stringToNumericId(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % 2147483647;
}

export function useUpcomingReminders({ villageId, userId }: UseUpcomingRemindersArgs) {
  const navigate = useNavigate();

  // 1. Fetch upcoming events for this village in the next 24 hours
  const { data: events = [] } = useQuery<UpcomingEvent[]>({
    queryKey: ['upcoming-events-reminders', villageId],
    enabled: !!villageId && !!userId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const now = new Date();
      const past1Hour = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await (supabase as any)
        .from('events')
        .select('id, title, event_date, location_tag')
        .eq('village_id', villageId)
        .gte('event_date', past1Hour)
        .lte('event_date', next24Hours);

      if (error) return [];
      return data ?? [];
    },
  });

  // 2. Fetch upcoming planned games for this village in the next 24 hours
  const { data: games = [] } = useQuery<UpcomingGame[]>({
    queryKey: ['upcoming-games-reminders', villageId],
    enabled: !!villageId && !!userId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const now = new Date();
      const past1Hour = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await (supabase as any)
        .from('games')
        .select('id, title, game_type, festival_date, venue, status')
        .eq('status', 'planned')
        .gte('festival_date', past1Hour)
        .lte('festival_date', next24Hours);

      if (error) return [];
      return data ?? [];
    },
  });

  // 3. Schedule OS-level LocalNotifications for Native Android / iOS
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (events.length === 0 && games.length === 0) return;

    const scheduleNativeReminders = async () => {
      try {
        const notificationsToSchedule: any[] = [];
        const now = Date.now();

        for (const ev of events) {
          const startTime = new Date(ev.event_date).getTime();
          const reminderTime = startTime - 5 * 60 * 1000; // 5 minutes before start

          if (reminderTime > now) {
            const timeStr = new Date(ev.event_date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
            notificationsToSchedule.push({
              id: stringToNumericId(`event-${ev.id}`),
              title: '⏰ Event Starting in 5 Minutes!',
              body: `${ev.title} starts at ${timeStr}${ev.location_tag ? ` at ${ev.location_tag}` : ''}. Tap to view!`,
              schedule: { at: new Date(reminderTime) },
              channelId: 'village_alerts',
              sound: 'default',
              smallIcon: 'ic_stat_notification',
              extra: { action_url: '/events', event_id: ev.id },
            });
          }
        }

        for (const gm of games) {
          if (!gm.festival_date) continue;
          const startTime = new Date(gm.festival_date).getTime();
          const reminderTime = startTime - 5 * 60 * 1000; // 5 minutes before start

          if (reminderTime > now) {
            const timeStr = new Date(gm.festival_date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
            notificationsToSchedule.push({
              id: stringToNumericId(`game-${gm.id}`),
              title: '🏆 Match Starting in 5 Minutes!',
              body: `${gm.title} (${gm.game_type}) is starting at ${timeStr}${gm.venue ? ` at ${gm.venue}` : ''}!`,
              schedule: { at: new Date(reminderTime) },
              channelId: 'village_alerts',
              sound: 'default',
              smallIcon: 'ic_stat_notification',
              extra: { action_url: `/games?game=${gm.id}&tab=live`, game_id: gm.id },
            });
          }
        }

        if (notificationsToSchedule.length > 0) {
          await LocalNotifications.schedule({ notifications: notificationsToSchedule });
        }
      } catch (err) {
        console.warn('Failed to schedule native reminders:', err);
      }
    };

    void scheduleNativeReminders();
  }, [events, games]);

  // 4. In-session 5-minute active alerts (fires for active app and web browser users)
  React.useEffect(() => {
    const checkActiveReminders = () => {
      const now = Date.now();
      const FIVE_MINUTES_MS = 5 * 60 * 1000;

      // Check events
      for (const ev of events) {
        const startTime = new Date(ev.event_date).getTime();
        const diff = startTime - now;

        if (diff > 0 && diff <= FIVE_MINUTES_MS) {
          const cacheKey = `vc_notified_event_5m_${ev.id}`;
          if (sessionStorage.getItem(cacheKey) !== 'true') {
            sessionStorage.setItem(cacheKey, 'true');

            const timeStr = new Date(ev.event_date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
            const title = '⏰ Event Starting in 5 Minutes!';
            const body = `${ev.title} starts at ${timeStr}${ev.location_tag ? ` at ${ev.location_tag}` : ''}!`;

            void showMobileNotification({
              title,
              body,
              data: { action_url: '/events', event_id: ev.id },
            });

            toast.info(title, {
              description: body,
              action: {
                label: 'View Event',
                onClick: () => navigate('/events'),
              },
            });
          }
        }
      }

      // Check planned games
      for (const gm of games) {
        if (!gm.festival_date) continue;
        const startTime = new Date(gm.festival_date).getTime();
        const diff = startTime - now;

        if (diff > 0 && diff <= FIVE_MINUTES_MS) {
          const cacheKey = `vc_notified_game_5m_${gm.id}`;
          if (sessionStorage.getItem(cacheKey) !== 'true') {
            sessionStorage.setItem(cacheKey, 'true');

            const title = '🏆 Match Starting in 5 Minutes!';
            const body = `${gm.title} (${gm.game_type}) is starting soon${gm.venue ? ` at ${gm.venue}` : ''}!`;
            const actionUrl = `/games?game=${gm.id}&tab=live`;

            void showMobileNotification({
              title,
              body,
              data: { action_url: actionUrl, game_id: gm.id },
            });

            toast.info(title, {
              description: body,
              action: {
                label: 'Watch Live',
                onClick: () => navigate(actionUrl),
              },
            });
          }
        }
      }
    };

    checkActiveReminders();
    const interval = window.setInterval(checkActiveReminders, 25_000);
    return () => window.clearInterval(interval);
  }, [events, games, navigate]);
}
