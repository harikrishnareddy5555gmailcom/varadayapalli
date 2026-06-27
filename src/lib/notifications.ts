import { supabase } from '@/services/supabaseService';
import { sendPushNotification } from '@/lib/pushNotifications';
import { CategoryPreferences, isNotificationAllowed, isTableMarkedAsMissing, markTableAsMissing } from '@/lib/notificationPreferences';

type NotificationKind =
  | 'announcement'
  | 'comment'
  | 'project_update'
  | 'event'
  | 'complaint_update'
  | 'emergency'
  | 'general';

interface BroadcastVillageNotificationArgs {
  villageId: string;
  title: string;
  message: string;
  type?: NotificationKind;
  actionUrl?: string | null;
  referenceId?: string | null;
  excludeUserId?: string | null;
}

export const broadcastVillageNotification = async ({
  villageId,
  title,
  message,
  type = 'general',
  actionUrl = null,
  referenceId = null,
  excludeUserId = null,
}: BroadcastVillageNotificationArgs) => {
  let settings: any = null;

  if (!isTableMarkedAsMissing('village_notification_settings')) {
    try {
      const { data, error } = await (supabase as any)
        .from('village_notification_settings')
        .select('notification_center_enabled, push_notifications_enabled, feed_notifications_enabled, status_notifications_enabled, category_preferences')
        .eq('village_id', villageId)
        .maybeSingle();

      if (error) {
        if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
          markTableAsMissing('village_notification_settings');
        }
      } else {
        settings = data;
      }
    } catch (err: any) {
      if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
        markTableAsMissing('village_notification_settings');
      }
    }
  }

  if (!settings && isTableMarkedAsMissing('village_notification_settings')) {
    try {
      const localData = localStorage.getItem(`fallback_village_notification_settings_${villageId}`);
      if (localData) {
        settings = JSON.parse(localData);
      }
    } catch (_) {}
  }

  const action = actionUrl ?? '';
  const isStatusNotification = action.includes('status=');
  const isFeedNotification = action.includes('/feed');
  const notification = { type, action_url: actionUrl, title, message };
  const villageCategoryPreferences = settings?.category_preferences as CategoryPreferences | undefined;

  if (settings?.notification_center_enabled === false) return;
  if (isStatusNotification && settings?.status_notifications_enabled === false) return;
  if (isFeedNotification && !isStatusNotification && settings?.feed_notifications_enabled === false) return;
  if (!isNotificationAllowed(notification, villageCategoryPreferences, null, 'inApp')) return;

  const { error } = await (supabase as any).rpc('create_village_notifications', {
    p_village_id: villageId,
    p_title: title,
    p_message: message,
    p_type: type,
    p_action_url: actionUrl,
    p_reference_id: referenceId,
    p_exclude_user_id: excludeUserId,
  });

  if (error) throw error;

  if (settings?.push_notifications_enabled === false) return;
  if (!isNotificationAllowed(notification, villageCategoryPreferences, null, 'push')) return;

  await sendPushNotification({
    villageId,
    title,
    message,
    type,
    actionUrl,
    referenceId,
    excludeUserId,
  });
};

export const sendUserNotification = async ({
  userId,
  villageId,
  title,
  message,
  type = 'general',
  actionUrl = null,
  referenceId = null,
}: Omit<BroadcastVillageNotificationArgs, 'excludeUserId'> & { userId: string }) => {
  const fetchVillageSettings = async () => {
    if (isTableMarkedAsMissing('village_notification_settings')) {
      try {
        const localData = localStorage.getItem(`fallback_village_notification_settings_${villageId}`);
        if (localData) return { data: JSON.parse(localData) };
      } catch (_) {}
      return { data: null };
    }
    try {
      const { data, error } = await (supabase as any)
        .from('village_notification_settings')
        .select('notification_center_enabled, push_notifications_enabled, category_preferences')
        .eq('village_id', villageId)
        .maybeSingle();

      if (error) {
        if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
          markTableAsMissing('village_notification_settings');
        }
      }
      return { data };
    } catch (err: any) {
      if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
        markTableAsMissing('village_notification_settings');
      }
      return { data: null };
    }
  };

  const fetchUserSettings = async () => {
    if (isTableMarkedAsMissing('user_notification_preferences')) {
      try {
        const localData = localStorage.getItem(`fallback_user_notification_prefs_${userId}_${villageId}`);
        if (localData) return { data: JSON.parse(localData) };
      } catch (_) {}
      return { data: null };
    }
    try {
      const { data, error } = await (supabase as any)
        .from('user_notification_preferences')
        .select('in_app_notifications_enabled, push_notifications_enabled, category_preferences')
        .eq('user_id', userId)
        .eq('village_id', villageId)
        .maybeSingle();

      if (error) {
        if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
          markTableAsMissing('user_notification_preferences');
        }
      }
      return { data };
    } catch (err: any) {
      if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
        markTableAsMissing('user_notification_preferences');
      }
      return { data: null };
    }
  };

  const [villageResult, userResult] = await Promise.all([
    fetchVillageSettings(),
    fetchUserSettings()
  ]);

  const villageSettings = villageResult.data;
  const userSettings = userResult.data;
  const notification = { type, action_url: actionUrl, title, message };

  if (villageSettings?.notification_center_enabled === false) return;
  if (userSettings?.in_app_notifications_enabled === false) return;
  if (!isNotificationAllowed(
    notification,
    villageSettings?.category_preferences as CategoryPreferences | undefined,
    userSettings?.category_preferences as CategoryPreferences | undefined,
    'inApp',
  )) return;

  const { error } = await (supabase as any).from('notifications').insert({
    user_id: userId,
    village_id: villageId,
    title,
    message,
    type,
    action_url: actionUrl,
    reference_id: referenceId,
  });

  if (error) throw error;

  if (villageSettings?.push_notifications_enabled === false || userSettings?.push_notifications_enabled === false) return;
  if (!isNotificationAllowed(
    notification,
    villageSettings?.category_preferences as CategoryPreferences | undefined,
    userSettings?.category_preferences as CategoryPreferences | undefined,
    'push',
  )) return;

  await sendPushNotification({
    userId,
    villageId,
    title,
    message,
    type,
    actionUrl,
    referenceId,
  });
};

export const buildNotificationPath = (basePath: string, entityKey?: string, entityId?: string | null) => {
  if (!entityKey || !entityId) return basePath;
  const params = new URLSearchParams({ [entityKey]: entityId });
  return `${basePath}?${params.toString()}`;
};
