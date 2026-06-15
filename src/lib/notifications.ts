import { supabase } from '@/services/supabaseService';
import { sendPushNotification } from '@/lib/pushNotifications';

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
  const { data: settings } = await (supabase as any)
    .from('village_notification_settings')
    .select('notification_center_enabled, push_notifications_enabled, feed_notifications_enabled, status_notifications_enabled')
    .eq('village_id', villageId)
    .maybeSingle();

  const action = actionUrl ?? '';
  const isStatusNotification = action.includes('status=');
  const isFeedNotification = action.includes('/feed');

  if (settings?.notification_center_enabled === false) return;
  if (isStatusNotification && settings?.status_notifications_enabled === false) return;
  if (isFeedNotification && !isStatusNotification && settings?.feed_notifications_enabled === false) return;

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
