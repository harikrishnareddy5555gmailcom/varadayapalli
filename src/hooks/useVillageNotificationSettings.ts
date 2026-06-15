import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useVillage } from '@/contexts/VillageContext';

export type VillageNotificationSettings = {
  village_id: string;
  notification_center_enabled: boolean;
  push_notifications_enabled: boolean;
  feed_notifications_enabled: boolean;
  status_notifications_enabled: boolean;
  feed_display_name: string;
  updated_at?: string;
};

export const defaultVillageNotificationSettings = (villageId = ''): VillageNotificationSettings => ({
  village_id: villageId,
  notification_center_enabled: true,
  push_notifications_enabled: true,
  feed_notifications_enabled: true,
  status_notifications_enabled: true,
  feed_display_name: 'Village Feed',
});

export function useVillageNotificationSettings() {
  const { currentVillage } = useVillage();
  const villageId = currentVillage?.id ?? '';

  return useQuery<VillageNotificationSettings>({
    queryKey: ['village-notification-settings', villageId],
    enabled: !!villageId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('village_notification_settings')
        .select('*')
        .eq('village_id', villageId)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') throw error;
      return (data ?? defaultVillageNotificationSettings(villageId)) as VillageNotificationSettings;
    },
    staleTime: 30_000,
  });
}
