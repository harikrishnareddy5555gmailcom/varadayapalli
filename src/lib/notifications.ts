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

export const isValidUuid = (id?: string | null): boolean =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim());

interface BroadcastVillageNotificationArgs {
  villageId: string;
  title: string;
  message: string;
  type?: 'general' | 'alert' | 'event' | 'complaint' | 'status' | 'feed' | 'announcement' | 'complaint_update';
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

  const safeReferenceId = isValidUuid(referenceId) ? referenceId!.trim() : null;

  let rpcSucceeded = false;
  try {
    const { error } = await (supabase as any).rpc('create_village_notifications', {
      p_village_id: villageId,
      p_title: title,
      p_message: message,
      p_type: type,
      p_action_url: actionUrl,
      p_reference_id: safeReferenceId,
      p_exclude_user_id: excludeUserId,
    });
    if (!error) {
      rpcSucceeded = true;
    }
  } catch {
    // RPC failed or not updated yet; fallback to direct notification insertion
  }

  // Fallback: If RPC failed (e.g. overloaded function in database), insert in-app notifications directly
  if (!rpcSucceeded && villageId) {
    try {
      const { data: villageResidents } = await (supabase as any)
        .from('profiles')
        .select('id, user_id')
        .eq('village_id', villageId);

      if (villageResidents && villageResidents.length > 0) {
        const notifPayloads = villageResidents
          .filter((p: any) => {
            const uid = p.user_id || p.id;
            return uid && uid !== excludeUserId && p.id !== excludeUserId;
          })
          .map((p: any) => ({
            user_id: p.user_id || p.id,
            village_id: villageId,
            title,
            message,
            type,
            action_url: actionUrl,
            reference_id: safeReferenceId,
          }));

        if (notifPayloads.length > 0) {
          await (supabase as any).from('notifications').insert(notifPayloads);
        }
      }
    } catch {
      // Direct insertion fallback failed silently
    }
  }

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
    reference_id: isValidUuid(referenceId) ? referenceId : null,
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

export const sendTeamMembersNotification = async ({
  teamId,
  villageId,
  title,
  message,
  type = 'announcement',
  actionUrl = '/teams',
  excludeUserId = null,
}: {
  teamId: string;
  villageId: string;
  title: string;
  message: string;
  type?: string;
  actionUrl?: string;
  excludeUserId?: string | null;
}) => {
  try {
    let members: Array<{ user_id: string; notifications_enabled?: boolean }> = [];
    const { data: rawMembers, error: colError } = await (supabase as any)
      .from('team_members')
      .select('user_id, notifications_enabled')
      .eq('team_id', teamId);

    if (colError) {
      // Fallback if notifications_enabled column is not yet migrated
      const { data: fallbackMembers } = await (supabase as any)
        .from('team_members')
        .select('user_id')
        .eq('team_id', teamId);
      members = fallbackMembers ?? [];
    } else {
      members = rawMembers ?? [];
    }

    if (!members || members.length === 0) return;

    const recipientIds = members
      .filter((m) => {
        if (!m.user_id || m.user_id === excludeUserId) return false;
        if (m.notifications_enabled === false) return false;
        // Check local storage mute cache
        try {
          if (typeof window !== 'undefined' && localStorage.getItem(`vc_team_notif_muted_${teamId}_${m.user_id}`) === 'true') {
            return false;
          }
        } catch (_) {}
        return true;
      })
      .map((m) => m.user_id);

    if (recipientIds.length === 0) return;

    for (const uid of recipientIds) {
      try {
        await sendUserNotification({
          userId: uid,
          villageId,
          title,
          message,
          type: type as any,
          actionUrl,
          referenceId: teamId,
        });
      } catch (e) {
        console.warn(`Failed sending team notification to ${uid}:`, e);
      }
    }
  } catch (err) {
    console.error('Error broadcasting team notification:', err);
  }
};

export const notifyAdminsNewEvent = async ({
  villageId,
  eventId,
  title,
  eventDate,
  locationTag,
  excludeUserId,
}: {
  villageId: string;
  eventId: string;
  title: string;
  eventDate: string;
  locationTag?: string | null;
  excludeUserId?: string | null;
}) => {
  try {
    const formattedDate = new Date(eventDate).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const notifTitle = '📅 New Event Created';
    const notifMessage = `"${title}" scheduled for ${formattedDate}${locationTag ? ` at ${locationTag}` : ''}.`;
    const actionUrl = '/events';

    const [{ data: superAdmins }, { data: villageAdmins }] = await Promise.all([
      (supabase as any).from('user_roles').select('user_id').eq('role', 'super_admin'),
      villageId
        ? (supabase as any).from('user_roles').select('user_id').eq('role', 'admin').eq('village_id', villageId)
        : (supabase as any).from('user_roles').select('user_id').eq('role', 'admin'),
    ]);

    const adminUserIds = Array.from(new Set([
      ...(superAdmins ?? []).map((r: any) => r.user_id),
      ...(villageAdmins ?? []).map((r: any) => r.user_id),
    ])).filter((uid: string) => uid && uid !== excludeUserId);

    for (const adminId of adminUserIds) {
      try {
        await (supabase as any).from('notifications').insert({
          user_id: adminId,
          village_id: villageId,
          title: notifTitle,
          message: notifMessage,
          type: 'event',
          action_url: actionUrl,
          reference_id: isValidUuid(eventId) ? eventId : null,
        });
      } catch (_) {}
    }

    await sendPushNotification({
      villageId,
      title: notifTitle,
      message: notifMessage,
      type: 'event',
      actionUrl,
      referenceId: eventId,
      excludeUserId,
      audience: 'event_admins',
    });
  } catch (err) {
    console.error('Failed to notify admins of new event:', err);
  }
};

