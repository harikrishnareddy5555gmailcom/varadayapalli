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
}

const nativeListenerHandles: Array<{ remove: () => Promise<void> }> = [];
let activeToken: string | null = null;

export function isNativePushEnabled() {
  return Capacitor.isNativePlatform() && import.meta.env.VITE_ENABLE_PUSH_NOTIFICATIONS === 'true';
}

export async function registerPushNotifications({
  userId,
  villageId,
  navigate,
  queryClient,
}: RegisterPushNotificationsArgs) {
  if (!isNativePushEnabled()) return;

  try {
    const permission = await requestNotificationPermissions({ quiet: true });
    if (!permission.granted) return;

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
      try {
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
              channelId: 'village_updates',
              schedule: { at: new Date(Date.now() + 250) },
            },
          ],
        });
      } catch (error) {
        console.warn('Could not show incoming push notification:', error);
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

    await PushNotifications.register();
  } catch (error) {
    console.warn('Mobile notifications are unavailable:', error);
    await clearPushListeners();
  }
}

export async function updateRegisteredPushToken(userId: string, villageId?: string | null) {
  if (!isNativePushEnabled()) return;
  if (!activeToken) return;
  await savePushToken(activeToken, userId, villageId);
}

export async function clearPushListeners() {
  while (nativeListenerHandles.length > 0) {
    const handle = nativeListenerHandles.pop();
    try {
      await handle?.remove();
    } catch (error) {
      console.warn('Could not remove push notification listener:', error);
    }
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
