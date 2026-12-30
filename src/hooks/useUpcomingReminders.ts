import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { supabase } from '@/services/supabaseService';
import { showMobileNotification } from '@/lib/pushNotifications';
import { formatTimeValue12Hour } from '@/lib/dateTime';
import { isEventMuted, isAllEventsMuted } from '@/lib/eventNotificationPreferences';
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

interface UpcomingProgram {
  id: string;
  event_id: string;
  title: string;
  description?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  event_title?: string;
  event_date?: string;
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

function getProgramStartTimestamp(eventDateIso?: string, startTimeStr?: string | null): number | null {
  if (!eventDateIso || !startTimeStr) return null;
  try {
    const eventDate = new Date(eventDateIso);
    if (Number.isNaN(eventDate.getTime())) return null;

    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(eventDate);

    const year = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    if (!year || !month || !day) return null;

    const cleanTime = startTimeStr.trim().slice(0, 5);
    const [hh, mm] = cleanTime.split(':');
    if (!hh || !mm) return null;

    const isoString = `${year}-${month}-${day}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:00+05:30`;
    const d = new Date(isoString);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  } catch {
    return null;
  }
}

export function useUpcomingReminders({ villageId, userId }: UseUpcomingRemindersArgs) {
  const navigate = useNavigate();

  // 1. Fetch upcoming events for this village in the next 24 hours
  const { data: events = [] } = useQuery<UpcomingEvent[]>({
    queryKey: ['upcoming-events-reminders', villageId],
    enabled: !!villageId && !!userId,
    refetchInterval: 15 * 60_000,
    queryFn: async () => {
      const now = new Date();
      const past1Hour = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const next7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await (supabase as any)
        .from('events')
        .select('id, title, event_date, location_tag')
        .eq('village_id', villageId)
        .gte('event_date', past1Hour)
        .lte('event_date', next7Days);

      if (error) return [];
      return data ?? [];
    },
  });

  // 2. Fetch sub-events / programmes for these upcoming events
  const eventIds = events.map(e => e.id);
  const { data: programs = [] } = useQuery<UpcomingProgram[]>({
    queryKey: ['upcoming-programs-reminders', eventIds.join(',')],
    enabled: eventIds.length > 0,
    refetchInterval: 15 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('event_programs')
        .select('id, event_id, title, description, start_time, end_time')
        .in('event_id', eventIds);

      if (error || !data) return [];

      const eventMap = new Map<string, UpcomingEvent>();
      for (const ev of events) eventMap.set(ev.id, ev);

      return data.map((p: any) => {
        const ev = eventMap.get(p.event_id);
        return {
          ...p,
          event_title: ev?.title,
          event_date: ev?.event_date,
          location_tag: ev?.location_tag,
        };
      });
    },
  });

  // 3. Fetch upcoming planned games for this village in the next 7 days
  const { data: games = [] } = useQuery<UpcomingGame[]>({
    queryKey: ['upcoming-games-reminders', villageId],
    enabled: !!villageId && !!userId,
    refetchInterval: 15 * 60_000,
    queryFn: async () => {
      const now = new Date();
      const past1Hour = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const next7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const { data, error } = await (supabase as any)
        .from('games')
        .select('id, title, game_type, festival_date, venue, status')
        .eq('village_id', villageId)
        .eq('status', 'planned')
        .gte('festival_date', past1Hour)
        .lte('festival_date', next7Days);

      if (error) return [];
      return data ?? [];
    },
  });

  // 4. Schedule OS-level LocalNotifications for Native Android / iOS (fires even if app is closed!)
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (events.length === 0 && games.length === 0 && programs.length === 0) return;

    const scheduleNativeReminders = async () => {
      try {
        // Ensure high-priority notification channel exists on Android
        if (Capacitor.getPlatform() === 'android') {
          try {
            await (LocalNotifications as any).createChannel?.({
              id: 'village_alerts',
              name: 'Village Alerts',
              description: 'Important village notifications and event reminders',
              importance: 5,
              visibility: 1,
              sound: 'default',
              vibration: true,
              lights: true,
            });
          } catch {}
        }

        // Check / request notification permissions
        try {
          const perm = await LocalNotifications.checkPermissions();
          if (perm.display !== 'granted') {
            await LocalNotifications.requestPermissions();
          }
        } catch {}

        const notificationsToSchedule: any[] = [];
        const now = Date.now();
        const allMuted = isAllEventsMuted(userId, villageId);

        // Schedule event reminders (if not muted for this user)
        if (!allMuted) {
          for (const ev of events) {
            if (isEventMuted(userId, ev.id)) continue;
            const startTime = new Date(ev.event_date).getTime();
            const reminderTime = startTime - 5 * 60 * 1000; // 5 minutes before start

            const targetTime = reminderTime > now
              ? reminderTime
              : (startTime > now && (now - reminderTime < 5 * 60 * 1000) ? now + 1500 : null);

            if (targetTime) {
              const timeStr = new Date(ev.event_date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
              notificationsToSchedule.push({
                id: stringToNumericId(`event-${ev.id}`),
                title: '⏰ Event Starting in 5 Minutes!',
                body: `${ev.title} starts at ${timeStr}${ev.location_tag ? ` at ${ev.location_tag}` : ''}. Tap to view!`,
                schedule: {
                  at: new Date(targetTime),
                  allowWhileIdle: true, // Crucial for Android Doze mode: fires even when screen is locked/app closed
                },
                channelId: 'village_alerts',
                sound: 'default',
                smallIcon: 'ic_stat_notification',
                extra: { action_url: '/events', event_id: ev.id },
              });
            }
          }

          // Schedule sub-event / programme reminders (if event not muted for this user)
          for (const p of programs) {
            if (isEventMuted(userId, p.event_id)) continue;
            const progStart = getProgramStartTimestamp(p.event_date, p.start_time);
            if (!progStart) continue;

            const reminderTime = progStart - 5 * 60 * 1000;
            const targetTime = reminderTime > now
              ? reminderTime
              : (progStart > now && (now - reminderTime < 5 * 60 * 1000) ? now + 1500 : null);

            if (targetTime) {
              const timeStr = p.start_time ? formatTimeValue12Hour(p.start_time) : 'soon';
              notificationsToSchedule.push({
                id: stringToNumericId(`prog-${p.id}`),
                title: '⏰ Programme Starting in 5 Minutes!',
                body: `"${p.title}" (${p.event_title || 'Event'}) starts at ${timeStr}${p.location_tag ? ` at ${p.location_tag}` : ''}. Tap to view!`,
                schedule: {
                  at: new Date(targetTime),
                  allowWhileIdle: true, // Fires even when screen is locked / app closed
                },
                channelId: 'village_alerts',
                sound: 'default',
                smallIcon: 'ic_stat_notification',
                extra: { action_url: '/events', event_id: p.event_id, program_id: p.id },
              });
            }
          }
        }

        // Schedule planned games reminders
        for (const gm of games) {
          if (!gm.festival_date) continue;
          const startTime = new Date(gm.festival_date).getTime();
          const reminderTime = startTime - 5 * 60 * 1000; // 5 minutes before start

          const targetTime = reminderTime > now
            ? reminderTime
            : (startTime > now && (now - reminderTime < 5 * 60 * 1000) ? now + 1500 : null);

          if (targetTime) {
            const timeStr = new Date(gm.festival_date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
            notificationsToSchedule.push({
              id: stringToNumericId(`game-${gm.id}`),
              title: '🏆 Match Starting in 5 Minutes!',
              body: `${gm.title} (${gm.game_type}) is starting at ${timeStr}${gm.venue ? ` at ${gm.venue}` : ''}!`,
              schedule: {
                at: new Date(targetTime),
                allowWhileIdle: true,
              },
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
        // Silently catch background errors to avoid noisy logs
      }
    };

    void scheduleNativeReminders();
  }, [events, games, programs, userId, villageId]);

  // 5. In-session 5-minute active alerts (fires for active app and web browser users)
  React.useEffect(() => {
    const checkActiveReminders = () => {
      const now = Date.now();
      const FIVE_MINUTES_MS = 5 * 60 * 1000;
      const allMuted = isAllEventsMuted(userId, villageId);

      if (!allMuted) {
        // Check events
        for (const ev of events) {
          if (isEventMuted(userId, ev.id)) continue;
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

        // Check sub-event / programmes
        for (const p of programs) {
          if (isEventMuted(userId, p.event_id)) continue;
          const progStart = getProgramStartTimestamp(p.event_date, p.start_time);
          if (!progStart) continue;

          const diff = progStart - now;
          if (diff > 0 && diff <= FIVE_MINUTES_MS) {
            const cacheKey = `vc_notified_program_5m_${p.id}`;
            if (sessionStorage.getItem(cacheKey) !== 'true') {
              sessionStorage.setItem(cacheKey, 'true');

              const timeStr = p.start_time ? formatTimeValue12Hour(p.start_time) : 'soon';
              const notifTitle = '⏰ Programme Starting in 5 Minutes!';
              const notifBody = `"${p.title}" (${p.event_title || 'Event'}) starts at ${timeStr}${p.location_tag ? ` at ${p.location_tag}` : ''}!`;

              void showMobileNotification({
                title: notifTitle,
                body: notifBody,
                data: { action_url: '/events', event_id: p.event_id, program_id: p.id },
              });

              toast.info(notifTitle, {
                description: notifBody,
                action: {
                  label: 'View Events',
                  onClick: () => navigate('/events'),
                },
              });
            }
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
  }, [events, games, programs, navigate, userId, villageId]);
}
