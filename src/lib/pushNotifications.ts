import type { QueryClient } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { PushNotifications, type Token } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { supabase } from '@/services/supabaseService';
import { toast } from 'sonner';
import { requestNotificationPermissions } from '@/lib/mobilePermissions';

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
  audience?: 'registration_admins' | 'event_admins';
}

const nativeListenerHandles: Array<{ remove: () => Promise<void> }> = [];
const TOKEN_SAVE_RETRY_DELAYS = [0, 1500, 4000];
const ANDROID_NOTIFICATION_CHANNEL_ID = 'village_alerts';

let activeToken: string | null = null;
let listenersReady = false;
let registrationInFlight: Promise<void> | null = null;
let registeredUserId: string | null = null;

export function isNativePushEnabled() {
  return Capacitor.isNativePlatform() && import.meta.env.VITE_ENABLE_PUSH_NOTIFICATIONS === 'true';
}

export async function registerPushNotifications({
  userId,
  villageId,
  navigate,
  queryClient,
}: RegisterPushNotificationsArgs) {
  if (!isNativePushEnabled() || !userId) return;

  if (registrationInFlight && registeredUserId === userId) {
    await registrationInFlight;
    if (activeToken) {
      await savePushTokenWithRetry(activeToken, userId, villageId);
    }
    return;
  }

  registeredUserId = userId;
  registrationInFlight = (async () => {
    try {
      const permission = await requestNotificationPermissions({ force: true });
      if (!permission.granted) {
        toast.error('Notifications are disabled. You can allow them later to receive village updates.', { id: 'push-disabled' });
        return;
      }

      await ensurePushChannel();
      await ensurePushListeners({ userId, villageId, navigate, queryClient });
      await PushNotifications.register();

      if (activeToken) {
        await savePushTokenWithRetry(activeToken, userId, villageId);
      }
    } catch (error) {
      toast.error('Could not enable mobile notifications.', { id: 'push-enable-error' });
      await clearPushListeners();
    } finally {
      registrationInFlight = null;
    }
  })();

  await registrationInFlight;
}

export async function updateRegisteredPushToken(userId: string, villageId?: string | null) {
  if (!isNativePushEnabled() || !userId || !activeToken) return;
  await savePushTokenWithRetry(activeToken, userId, villageId);
}

export async function clearPushListeners() {
  while (nativeListenerHandles.length > 0) {
    const handle = nativeListenerHandles.pop();
    try {
      await handle?.remove();
    } catch (error) {
    }
  }

  listenersReady = false;
  registeredUserId = null;
}

export async function sendPushNotification(args: SendPushArgs) {
  try {
    const { data, error } = await supabase.functions.invoke('send-push-notification', {
      body: args,
    });

    if (error) {
      console.warn('Push notification request returned error:', error, args);
      return { sent: 0, failed: 0, error };
    }

    return data;
  } catch (error) {
    console.warn('Failed to invoke send-push-notification:', error, args);
    return { sent: 0, failed: 0, error };
  }
}

async function ensurePushListeners({
  userId,
  villageId,
  navigate,
  queryClient,
}: RegisterPushNotificationsArgs) {
  if (listenersReady) return;

  await clearPushListeners();

  const registrationHandle = await PushNotifications.addListener('registration', async (token: Token) => {
    activeToken = token.value;
    await savePushTokenWithRetry(token.value, userId, villageId);
  });

  const registrationErrorHandle = await PushNotifications.addListener('registrationError', (error) => {
    console.error('Push registration failed', error);
    toast.error('Could not register this device for notifications.', { id: 'push-reg-error' });
  });

  const receivedHandle = await PushNotifications.addListener('pushNotificationReceived', async (notification) => {
    try {
      await queryClient.invalidateQueries({ queryKey: ['notifications', userId] });

      const data = (notification.data ?? {}) as PushPayload;
      await showMobileNotification({
        title: notification.title ?? data.title ?? 'Village update',
        body: notification.body ?? data.body ?? '',
        data: data as any,
      });
    } catch (error) {
    }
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

  listenersReady = true;
}

async function ensurePushChannel() {
  if (Capacitor.getPlatform() !== 'android') return;

  try {
    await (LocalNotifications as any).createChannel?.({
      id: ANDROID_NOTIFICATION_CHANNEL_ID,
      name: 'Village Alerts',
      description: 'Important village app updates and alerts',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true,
      lights: true,
    });

    await (PushNotifications as any).createChannel?.({
      id: ANDROID_NOTIFICATION_CHANNEL_ID,
      name: 'Village Alerts',
      description: 'Important village app updates and alerts',
      importance: 5,
      visibility: 1,
      sound: 'default',
    });
  } catch (error) {
  }
}

export async function showMobileNotification({
  title,
  body,
  data = {},
}: {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}) {
  if (!Capacitor.isNativePlatform()) {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        try {
          const n = new Notification(title || 'Village update', {
            body: body || '',
            icon: '/pwa-192x192.png',
            badge: '/favicon.ico',
            data,
          });
          n.onclick = () => {
            window.focus();
            const targetUrl = (data?.action_url as string) || '';
            if (targetUrl) {
              if (/^https?:\/\//i.test(targetUrl)) {
                window.location.assign(targetUrl);
              } else {
                window.location.href = targetUrl.startsWith('/') ? targetUrl : `/${targetUrl}`;
              }
            }
          };
        } catch (_) {}
      }
    }
    return;
  }

  const permission = await requestNotificationPermissions({ force: true });
  if (!permission.granted) return;

  await ensurePushChannel();
  await LocalNotifications.schedule({
    notifications: [
      {
        id: Math.floor((Date.now() + Math.random() * 1000) % 2147483647),
        title: title || 'Village update',
        body: body || '',
        extra: data,
        channelId: ANDROID_NOTIFICATION_CHANNEL_ID,
        sound: 'default',
        smallIcon: 'ic_stat_notification',
      },
    ],
  });
}

async function savePushTokenWithRetry(token: string, userId: string, villageId?: string | null) {
  for (let index = 0; index < TOKEN_SAVE_RETRY_DELAYS.length; index += 1) {
    const delayMs = TOKEN_SAVE_RETRY_DELAYS[index];
    if (delayMs > 0) {
      await wait(delayMs);
    }

    const success = await savePushToken(token, userId, villageId);
    if (success) return;
  }

  toast.error('Could not save this device for notifications. Please try again later.', { id: 'push-token-error' });
}

async function savePushToken(token: string, userId: string, villageId?: string | null) {
  const { error } = await (supabase as any)
    .rpc('register_device_push_token', {
      p_token: token,
      p_user_id: userId,
      p_village_id: villageId ?? null,
      p_platform: Capacitor.getPlatform(),
    });

  if (error) {
    console.error('Failed to register push token', error);
    return false;
  }

  return true;
}

function openPushTarget(actionUrl: string | undefined, navigate: RegisterPushNotificationsArgs['navigate']) {
  if (!actionUrl) return;

  if (/^https?:\/\//i.test(actionUrl)) {
    window.location.assign(actionUrl);
    return;
  }

  navigate(actionUrl, { replace: false });
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
