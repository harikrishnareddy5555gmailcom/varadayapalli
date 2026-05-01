import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { toast } from 'sonner';
import { isNativePushEnabled } from '@/lib/pushNotifications';

type PermissionState = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'unknown';

interface PermissionRequestOptions {
  force?: boolean;
  quiet?: boolean;
}

interface PermissionRequestResult {
  granted: boolean;
  state: PermissionState;
}

const RETRY_AFTER_MS = 1000 * 60 * 60 * 24;
const PROMPT_KEYS = {
  notifications: 'vc-permission-requested:notifications',
  storage: 'vc-permission-requested:storage',
  location: 'vc-permission-requested:location',
};

const isNative = () => Capacitor.isNativePlatform();

const canPrompt = (key: string, force?: boolean) => {
  if (force || typeof window === 'undefined') return true;
  const lastPrompt = Number(window.localStorage.getItem(key) ?? 0);
  return !lastPrompt || Date.now() - lastPrompt > RETRY_AFTER_MS;
};

const rememberPrompt = (key: string) => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, String(Date.now()));
};

const explain = (message: string, quiet?: boolean) => {
  if (!quiet) toast.info(message);
};

export async function requestNotificationPermissions(
  options: PermissionRequestOptions = {},
): Promise<PermissionRequestResult> {
  if (!isNative()) return { granted: true, state: 'granted' };
  if (!isNativePushEnabled()) return { granted: false, state: 'unknown' };

  try {
    const permissions = await PushNotifications.checkPermissions();
    let receive = (permissions.receive ?? 'unknown') as PermissionState;

    if (receive !== 'granted' && canPrompt(PROMPT_KEYS.notifications, options.force)) {
      explain('Allow notifications to receive village updates even when the app is closed.', options.quiet);
      rememberPrompt(PROMPT_KEYS.notifications);
      const requested = await PushNotifications.requestPermissions();
      receive = (requested.receive ?? 'unknown') as PermissionState;
    }

    const localPermissions = await LocalNotifications.checkPermissions();
    let display = (localPermissions.display ?? 'unknown') as PermissionState;
    if (display !== 'granted' && canPrompt(`${PROMPT_KEYS.notifications}:local`, options.force)) {
      rememberPrompt(`${PROMPT_KEYS.notifications}:local`);
      const requestedLocal = await LocalNotifications.requestPermissions();
      display = (requestedLocal.display ?? 'unknown') as PermissionState;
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

    const granted = receive === 'granted';
    if (!granted && !options.quiet) {
      toast.error('Notifications are blocked. You can allow them when prompted again.');
    }

    return { granted, state: receive };
  } catch (error) {
    console.warn('Notification permission request failed:', error);
    return { granted: false, state: 'unknown' };
  }
}

export async function requestStoragePermission(
  options: PermissionRequestOptions = {},
): Promise<PermissionRequestResult> {
  if (!isNative()) return { granted: true, state: 'granted' };

  try {
    const permissions = await Filesystem.checkPermissions();
    const publicStorage = ((permissions as { publicStorage?: PermissionState }).publicStorage ?? 'granted');
    if (publicStorage === 'granted') return { granted: true, state: 'granted' };

    let requestedStorage = publicStorage;
    if (canPrompt(PROMPT_KEYS.storage, options.force)) {
      explain('Allow file access so downloads and saved reports can be stored on this device.', options.quiet);
      rememberPrompt(PROMPT_KEYS.storage);
      const requested = await Filesystem.requestPermissions();
      requestedStorage = ((requested as { publicStorage?: PermissionState }).publicStorage ?? publicStorage);
    }

    const granted = requestedStorage === 'granted';
    if (!granted && !options.quiet) {
      toast.error('Storage permission was not granted. Downloads will use app storage when possible.');
    }

    return { granted, state: requestedStorage };
  } catch (error) {
    console.warn('Storage permission request failed:', error);
    return { granted: false, state: 'unknown' };
  }
}

export async function requestLocationPermission(
  options: PermissionRequestOptions & { timeout?: number } = {},
): Promise<PermissionRequestResult> {
  if (!isNative()) return { granted: true, state: 'granted' };
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { granted: false, state: 'unknown' };
  }

  if (!canPrompt(PROMPT_KEYS.location, options.force)) {
    return { granted: false, state: 'unknown' };
  }

  explain('Allow GPS access for maps, village locations, and accurate check-ins.', options.quiet);
  rememberPrompt(PROMPT_KEYS.location);

  return await new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve({ granted: true, state: 'granted' }),
      (error) => {
        const denied = error.code === error.PERMISSION_DENIED;
        if (denied && !options.quiet) {
          toast.error('Location permission was not granted. You can allow it when prompted again.');
        }
        resolve({ granted: false, state: denied ? 'denied' : 'unknown' });
      },
      {
        enableHighAccuracy: true,
        maximumAge: 60_000,
        timeout: options.timeout ?? 8000,
      },
    );
  });
}

export async function requestEssentialMobilePermissions(options: PermissionRequestOptions = {}) {
  if (!isNative()) return;

  await requestNotificationPermissions(options);
  await requestStoragePermission(options);
  await requestLocationPermission({ ...options, timeout: 8000 });
}
