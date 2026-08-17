import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useVillage } from '@/contexts/VillageContext';
import { CategoryPreferences, defaultCategoryPreferences, isTableMarkedAsMissing, markTableAsMissing } from '@/lib/notificationPreferences';

export type VillageNotificationSettings = {
  village_id: string;
  notification_center_enabled: boolean;
  push_notifications_enabled: boolean;
  feed_notifications_enabled: boolean;
  status_notifications_enabled: boolean;
  feed_display_name: string;
  category_preferences: CategoryPreferences;
  allow_user_customization: boolean;
  updated_at?: string;
};

export const defaultVillageNotificationSettings = (villageId = ''): VillageNotificationSettings => ({
  village_id: villageId,
  notification_center_enabled: true,
  push_notifications_enabled: true,
  feed_notifications_enabled: true,
  status_notifications_enabled: true,
  feed_display_name: 'Village Updates',
  category_preferences: defaultCategoryPreferences(),
  allow_user_customization: true,
});

export function useVillageNotificationSettings() {
  const { currentVillage } = useVillage();
  const villageId = currentVillage?.id ?? '';

  return useQuery<VillageNotificationSettings>({
    queryKey: ['village-notification-settings', villageId],
    enabled: !!villageId,
    queryFn: async () => {
      if (isTableMarkedAsMissing('village_notification_settings')) {
        try {
          const key = `fallback_village_notification_settings_${villageId}`;
          const localData = localStorage.getItem(key);
          if (localData) {
            return JSON.parse(localData) as VillageNotificationSettings;
          }
        } catch (_) {}
        return defaultVillageNotificationSettings(villageId);
      }

      try {
        const { data, error } = await (supabase as any)
          .from('village_notification_settings')
          .select('*')
          .eq('village_id', villageId)
          .maybeSingle();

        if (error) {
          if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
            markTableAsMissing('village_notification_settings');
            try {
              const key = `fallback_village_notification_settings_${villageId}`;
              const localData = localStorage.getItem(key);
              if (localData) {
                return JSON.parse(localData) as VillageNotificationSettings;
              }
            } catch (_) {}
            return defaultVillageNotificationSettings(villageId);
          }
          if (error.code !== 'PGRST116') throw error;
        }
        return (data ?? defaultVillageNotificationSettings(villageId)) as VillageNotificationSettings;
      } catch (err: any) {
        if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
          markTableAsMissing('village_notification_settings');
          try {
            const key = `fallback_village_notification_settings_${villageId}`;
            const localData = localStorage.getItem(key);
            if (localData) {
              return JSON.parse(localData) as VillageNotificationSettings;
            }
          } catch (_) {}
          return defaultVillageNotificationSettings(villageId);
        }
        throw err;
      }
    },
    staleTime: 30_000,
  });
}
