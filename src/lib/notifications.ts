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
