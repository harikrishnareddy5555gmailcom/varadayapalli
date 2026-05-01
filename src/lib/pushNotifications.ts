import type { QueryClient } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { PushNotifications, type Token } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { supabase } from '@/services/supabaseService';
import { toast } from 'sonner';

interface RegisterPushNotificationsArgs {
  userId: string;
  villageId?: string | null;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  queryClient: QueryClient;
}

interface PushPayload {
  title?: string;
  body?: string;
  action_url?: string;
  notification_id?: string;
}

export interface SendPushArgs {
  villageId?: string | null;
  userId?: string | null;
  title: string;
  message: string;
  type?: string;
  actionUrl?: string | null;
  referenceId?: string | null;
  excludeUserId?: string | null;
}

const nativeListenerHandles: Array<{ remove: () => Promise<void> }> = [];
let activeToken: string | null = null;

export async function registerPushNotifications({
  userId,
  villageId,
  navigate,
  queryClient,
}: RegisterPushNotificationsArgs) {
  if (!Capacitor.isNativePlatform()) return;

  const permissions = await PushNotifications.checkPermissions();
  const pushPermission = permissions.receive === 'prompt'
    ? await PushNotifications.requestPermissions()
    : permissions;

  if (pushPermission.receive !== 'granted') {
    toast.error('Notification permission is required for mobile alerts.');
    return;
  }

  if (Capacitor.getPlatform() === 'android') {
    await (PushNotifications as any).createChannel?.({
      id: 'village_updates',
      name: 'Village Updates',
      description: 'Village app updates and alerts',
      importance: 5,
      visibility: 1,
      sound: 'default',
    });
  }

  const localPermission = await LocalNotifications.checkPermissions();
  if (localPermission.display === 'prompt') {
    await LocalNotifications.requestPermissions();
  }

  await clearPushListeners();

  const registrationHandle = await PushNotifications.addListener('registration', async (token: Token) => {
    activeToken = token.value;
    await savePushToken(token.value, userId, villageId);
  });

  const registrationErrorHandle = await PushNotifications.addListener('registrationError', (error) => {
    console.error('Push registration failed:', error);
    toast.error('Could not enable mobile notifications.');
  });

  const receivedHandle = await PushNotifications.addListener('pushNotificationReceived', async (notification) => {
    await queryClient.invalidateQueries({ queryKey: ['notifications', userId] });

    const data = (notification.data ?? {}) as PushPayload;
    const permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted') return;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 2147483647),
          title: notification.title ?? data.title ?? 'Village update',
          body: notification.body ?? data.body ?? '',
          extra: data,
          schedule: { at: new Date(Date.now() + 250) },
        },
      ],
    });
  });

  const actionHandle = await PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
    const data = (event.notification.data ?? {}) as PushPayload;
    openPushTarget(data.action_url, navigate);
  });

  const localActionHandle = await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const data = (event.notification.extra ?? {}) as PushPayload;
    openPushTarget(data.action_url, navigate);
  });

  nativeListenerHandles.push(
    registrationHandle,
    registrationErrorHandle,
    receivedHandle,
    actionHandle,
    localActionHandle,
  );

  await PushNotifications.register();
}

export async function updateRegisteredPushToken(userId: string, villageId?: string | null) {
  if (!activeToken) return;
  await savePushToken(activeToken, userId, villageId);
}

export async function clearPushListeners() {
  while (nativeListenerHandles.length > 0) {
    const handle = nativeListenerHandles.pop();
    await handle?.remove();
  }
}

export async function sendPushNotification(args: SendPushArgs) {
  try {
    const { error } = await supabase.functions.invoke('send-push-notification', {
      body: args,
    });

    if (error) {
      console.warn('Push notification delivery failed:', error);
    }
  } catch (error) {
    console.warn('Push notification delivery failed:', error);
  }
}

async function savePushToken(token: string, userId: string, villageId?: string | null) {
  const { error } = await (supabase as any)
    .from('user_push_tokens')
    .upsert(
      {
        token,
        user_id: userId,
        village_id: villageId ?? null,
        platform: Capacitor.getPlatform(),
        enabled: true,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'token' },
    );

  if (error) {
    console.error('Failed to save push token:', error);
  }
}

function openPushTarget(actionUrl: string | undefined, navigate: RegisterPushNotificationsArgs['navigate']) {
  if (!actionUrl) return;

  if (/^https?:\/\//i.test(actionUrl)) {
    window.location.assign(actionUrl);
    return;
  }

  navigate(actionUrl, { replace: false });
}
