import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { toast } from 'sonner';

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
  appOpen: 'vc-permission-requested:app-open',
  notifications: 'vc-permission-requested:notifications',
  notificationsLocal: 'vc-permission-requested:notifications:local',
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

export async function requestNotificationPermissions(
  options: PermissionRequestOptions = {},
): Promise<PermissionRequestResult> {
  if (!isNative()) {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        return { granted: true, state: 'granted' };
      }
      if (Notification.permission !== 'denied' && canPrompt(PROMPT_KEYS.notifications, options.force)) {
        rememberPrompt(PROMPT_KEYS.notifications);
        try {
          const perm = await Notification.requestPermission();
          return { granted: perm === 'granted', state: perm as PermissionState };
        } catch (_) {
          return { granted: false, state: 'unknown' };
        }
      }
      return { granted: false, state: (Notification.permission as PermissionState) || 'unknown' };
    }
    return { granted: true, state: 'granted' };
  }

  try {
    const permissions = await PushNotifications.checkPermissions();
    let receive = (permissions.receive ?? 'unknown') as PermissionState;

    if (receive !== 'granted' && canPrompt(PROMPT_KEYS.notifications, options.force)) {
      if (!options.quiet) {
        toast.info('Allow notifications so village updates can reach your notification bar.');
      }
      rememberPrompt(PROMPT_KEYS.notifications);
      const requested = await PushNotifications.requestPermissions();
      receive = (requested.receive ?? 'unknown') as PermissionState;
    }

    const localPermissions = await LocalNotifications.checkPermissions();
    let display = (localPermissions.display ?? 'unknown') as PermissionState;
    if (display !== 'granted' && canPrompt(PROMPT_KEYS.notificationsLocal, options.force)) {
      rememberPrompt(PROMPT_KEYS.notificationsLocal);
      const requestedLocal = await LocalNotifications.requestPermissions();
      display = (requestedLocal.display ?? 'unknown') as PermissionState;
    }

    const granted = receive === 'granted' && display === 'granted';
    if (!granted && !options.quiet) {
      toast.error('Notification permission denied. You can retry later from the app.');
    }

    return { granted, state: receive };
  } catch (error) {
    if (!options.quiet) {
      toast.error('Could not request notification permission.');
    }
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

    let requestedStorage: PermissionState = publicStorage;
    if (canPrompt(PROMPT_KEYS.storage, options.force)) {
      if (!options.quiet) {
        toast.info('Allow file access so downloads and reports can be saved on this device.');
      }
      rememberPrompt(PROMPT_KEYS.storage);
      const requested = await Filesystem.requestPermissions();
      requestedStorage = ((requested as { publicStorage?: PermissionState }).publicStorage ?? publicStorage);
    }

    const granted = requestedStorage === 'granted';
    if (!granted && !options.quiet) {
      toast.error('Storage permission denied. Downloads may not save outside the app.');
    }

    return { granted, state: requestedStorage };
  } catch (error) {
    if (!options.quiet) {
      toast.error('Could not request storage permission.');
    }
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

  if (!options.quiet) {
    toast.info('Allow GPS access for maps, check-ins, and location-based features.');
  }
  rememberPrompt(PROMPT_KEYS.location);

  return await new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve({ granted: true, state: 'granted' }),
      (error) => {
        const denied = error.code === error.PERMISSION_DENIED;
        if (denied && !options.quiet) {
          toast.error('Location permission denied. You can retry later from the app.');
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
  if (!canPrompt(PROMPT_KEYS.appOpen, options.force)) return;

  rememberPrompt(PROMPT_KEYS.appOpen);

  await requestNotificationPermissions(options);
  await requestStoragePermission(options);
  await requestLocationPermission({ ...options, timeout: 8000 });
}
