import { supabase } from '@/services/supabaseService';
import { isTableMarkedAsMissing, markTableAsMissing } from '@/lib/notificationPreferences';

const LOCAL_STORAGE_EVENT_MUTE_PREFIX = 'vc_muted_event_';
const LOCAL_STORAGE_ALL_EVENTS_PREFIX = 'vc_all_events_muted_';
const LOCAL_STORAGE_USER_MUTES_SET = 'vc_user_event_mutes_';

/**
 * Check if a specific event is muted by this user
 */
export function isEventMuted(userId?: string | null, eventId?: string | null): boolean {
  if (!userId || !eventId) return false;
  try {
    return localStorage.getItem(`${LOCAL_STORAGE_EVENT_MUTE_PREFIX}${userId}_${eventId}`) === 'true';
  } catch {
    return false;
  }
}

/**
 * Check if ALL event notifications are turned off by this user
 */
export function isAllEventsMuted(userId?: string | null, villageId?: string | null): boolean {
  if (!userId) return false;
  try {
    return localStorage.getItem(`${LOCAL_STORAGE_ALL_EVENTS_PREFIX}${userId}_${villageId || 'global'}`) === 'true';
  } catch {
    return false;
  }
}

/**
 * Toggle mute for a specific event for this user ONLY
 */
export async function toggleEventMute(userId: string, eventId: string): Promise<boolean> {
  if (!userId || !eventId) return false;
  const current = isEventMuted(userId, eventId);
  const next = !current;

  // 1. Immediately write to localStorage for instant zero-lag UI
  try {
    if (next) {
      localStorage.setItem(`${LOCAL_STORAGE_EVENT_MUTE_PREFIX}${userId}_${eventId}`, 'true');
    } else {
      localStorage.removeItem(`${LOCAL_STORAGE_EVENT_MUTE_PREFIX}${userId}_${eventId}`);
    }

    // Keep set of muted IDs in localStorage
    const rawSet = localStorage.getItem(`${LOCAL_STORAGE_USER_MUTES_SET}${userId}`);
    const set = new Set<string>(rawSet ? JSON.parse(rawSet) : []);
    if (next) set.add(eventId);
    else set.delete(eventId);
    localStorage.setItem(`${LOCAL_STORAGE_USER_MUTES_SET}${userId}`, JSON.stringify(Array.from(set)));
  } catch {}

  // 2. Only sync to Supabase if table exists and is not marked as missing
  if (!isTableMarkedAsMissing('event_notification_mutes')) {
    try {
      if (next) {
        const { error } = await (supabase as any)
          .from('event_notification_mutes')
          .upsert({ user_id: userId, event_id: eventId }, { onConflict: 'user_id,event_id' });
        if (error && (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105')) {
          markTableAsMissing('event_notification_mutes');
        }
      } else {
        const { error } = await (supabase as any)
          .from('event_notification_mutes')
          .delete()
          .eq('user_id', userId)
          .eq('event_id', eventId);
        if (error && (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105')) {
          markTableAsMissing('event_notification_mutes');
        }
      }
    } catch (err: any) {
      if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
        markTableAsMissing('event_notification_mutes');
      }
    }
  }

  return next;
}

/**
 * Toggle all event notifications for this user ONLY
 */
export async function toggleAllEventsMute(userId: string, villageId?: string | null): Promise<boolean> {
  if (!userId) return false;
  const current = isAllEventsMuted(userId, villageId);
  const next = !current;
  const storageKey = `${LOCAL_STORAGE_ALL_EVENTS_PREFIX}${userId}_${villageId || 'global'}`;

  // 1. Immediately write to localStorage
  try {
    if (next) {
      localStorage.setItem(storageKey, 'true');
    } else {
      localStorage.removeItem(storageKey);
    }
  } catch {}

  // 2. Sync to user_notification_preferences in background if available and table exists
  if (!isTableMarkedAsMissing('user_notification_preferences')) {
    try {
      if (villageId) {
        const { data: existing, error: selectErr } = await (supabase as any)
          .from('user_notification_preferences')
          .select('category_preferences')
          .eq('user_id', userId)
          .eq('village_id', villageId)
          .maybeSingle();

        if (selectErr && (selectErr.status === 404 || selectErr.code === '42P01' || selectErr.code === 'PGRST105')) {
          markTableAsMissing('user_notification_preferences');
          return next;
        }

        const existingCat = existing?.category_preferences || {};
        const updatedCat = {
          ...existingCat,
          events: {
            inApp: !next,
            push: !next,
          },
        };

        await (supabase as any)
          .from('user_notification_preferences')
          .upsert({
            user_id: userId,
            village_id: villageId,
            category_preferences: updatedCat,
          }, { onConflict: 'user_id,village_id' });
      }
    } catch (err: any) {
      if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
        markTableAsMissing('user_notification_preferences');
      }
    }
  }

  return next;
}

/**
 * Fetch remote mutes on mount to keep local cache in sync (zero 404s)
 */
export async function syncUserEventMutes(userId: string): Promise<Set<string>> {
  const mutedEventIds = new Set<string>();
  if (!userId) return mutedEventIds;

  // 1. Load instantly from localStorage without any network call
  try {
    const rawSet = localStorage.getItem(`${LOCAL_STORAGE_USER_MUTES_SET}${userId}`);
    if (rawSet) {
      const parsed = JSON.parse(rawSet);
      if (Array.isArray(parsed)) {
        for (const id of parsed) mutedEventIds.add(id);
      }
    }
  } catch {}

  // 2. If table is marked missing, do not attempt network query to prevent 404 in console
  if (isTableMarkedAsMissing('event_notification_mutes')) {
    return mutedEventIds;
  }

  try {
    const { data, error } = await (supabase as any)
      .from('event_notification_mutes')
      .select('event_id')
      .eq('user_id', userId);

    if (error) {
      if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105' || error.code === 'PGRST204') {
        markTableAsMissing('event_notification_mutes');
      }
      return mutedEventIds;
    }

    if (data) {
      for (const row of data) {
        if (row.event_id) {
          mutedEventIds.add(row.event_id);
          try {
            localStorage.setItem(`${LOCAL_STORAGE_EVENT_MUTE_PREFIX}${userId}_${row.event_id}`, 'true');
          } catch {}
        }
      }
      try {
        localStorage.setItem(`${LOCAL_STORAGE_USER_MUTES_SET}${userId}`, JSON.stringify(Array.from(mutedEventIds)));
      } catch {}
    }
  } catch (err: any) {
    if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
      markTableAsMissing('event_notification_mutes');
    }
  }

  return mutedEventIds;
}
