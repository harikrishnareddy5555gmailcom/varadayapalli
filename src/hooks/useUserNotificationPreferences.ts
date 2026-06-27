import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { CategoryPreferences, defaultCategoryPreferences, isTableMarkedAsMissing, markTableAsMissing } from '@/lib/notificationPreferences';

export type UserNotificationPreferences = {
  user_id: string;
  village_id: string;
  in_app_notifications_enabled: boolean;
  push_notifications_enabled: boolean;
  category_preferences: CategoryPreferences;
  updated_at?: string;
};

export const defaultUserNotificationPreferences = (
  userId = '',
  villageId = '',
): UserNotificationPreferences => ({
  user_id: userId,
  village_id: villageId,
  in_app_notifications_enabled: true,
  push_notifications_enabled: true,
  category_preferences: defaultCategoryPreferences(),
});

export function useUserNotificationPreferences() {
  const { user } = useAuth();
  const { currentVillage } = useVillage();
  const villageId = currentVillage?.id ?? '';
  const userId = user?.id ?? '';

  return useQuery<UserNotificationPreferences>({
    queryKey: ['user-notification-preferences', userId, villageId],
    enabled: !!userId && !!villageId,
    queryFn: async () => {
      if (isTableMarkedAsMissing('user_notification_preferences')) {
        try {
          const key = `fallback_user_notification_prefs_${userId}_${villageId}`;
          const localData = localStorage.getItem(key);
          if (localData) {
            return JSON.parse(localData) as UserNotificationPreferences;
          }
        } catch (_) {}
        return defaultUserNotificationPreferences(userId, villageId);
      }

      try {
        const { data, error } = await (supabase as any)
          .from('user_notification_preferences')
          .select('*')
          .eq('user_id', userId)
          .eq('village_id', villageId)
          .maybeSingle();

        if (error) {
          if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
            markTableAsMissing('user_notification_preferences');
            try {
              const key = `fallback_user_notification_prefs_${userId}_${villageId}`;
              const localData = localStorage.getItem(key);
              if (localData) {
                return JSON.parse(localData) as UserNotificationPreferences;
              }
            } catch (_) {}
            return defaultUserNotificationPreferences(userId, villageId);
          }
          if (error.code !== 'PGRST116') throw error;
        }
        return (data ?? defaultUserNotificationPreferences(userId, villageId)) as UserNotificationPreferences;
      } catch (err: any) {
        if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
          markTableAsMissing('user_notification_preferences');
          try {
            const key = `fallback_user_notification_prefs_${userId}_${villageId}`;
            const localData = localStorage.getItem(key);
            if (localData) {
              return JSON.parse(localData) as UserNotificationPreferences;
            }
          } catch (_) {}
          return defaultUserNotificationPreferences(userId, villageId);
        }
        throw err;
      }
    },
    staleTime: 30_000,
  });
}
