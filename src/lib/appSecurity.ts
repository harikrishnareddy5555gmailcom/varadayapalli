import { Capacitor, registerPlugin } from '@capacitor/core';

type BiometricAuthPlugin = {
  isAvailable: () => Promise<{ available: boolean; status?: number; apiLevel?: number }>;
  authenticate: (options?: { title?: string; subtitle?: string }) => Promise<{ authenticated: boolean }>;
};

const LOCK_AFTER_MS = 5 * 60_000;
const LAST_UNLOCK_KEY = 'vc-security:last-unlock';
const LAST_BACKGROUND_KEY = 'vc-security:last-background';
const BIOMETRIC_ENABLED_KEY = 'vc-security:biometric-enabled';
const PIN_HASH_KEY = 'vc-security:pin-hash';
const BiometricAuth = registerPlugin<BiometricAuthPlugin>('BiometricAuth');

export type AppSecuritySettings = {
  biometricEnabled: boolean;
  pinEnabled: boolean;
};

function getBiometricPlugin(): BiometricAuthPlugin | null {
  return BiometricAuth;
}

export function isAppLockSupported() {
  return typeof window !== 'undefined';
}

export function isBiometricSupported() {
  return Capacitor.isNativePlatform();
}

export function shouldUseAppLock() {
  if (!isAppLockSupported()) return false;
  const settings = getAppSecuritySettings();
  return settings.pinEnabled || settings.biometricEnabled;
}

export function shouldPromptForAppUnlock() {
  if (!shouldUseAppLock() || typeof window === 'undefined') return false;
  const lastUnlock = Number(window.localStorage.getItem(LAST_UNLOCK_KEY) ?? 0);
  return !lastUnlock || Date.now() - lastUnlock > LOCK_AFTER_MS;
}

export function shouldPromptForAppUnlockAfterResume() {
  if (!shouldUseAppLock() || typeof window === 'undefined') return false;
  const lastBackground = Number(window.localStorage.getItem(LAST_BACKGROUND_KEY) ?? 0);
  return Boolean(lastBackground) && Date.now() - lastBackground > LOCK_AFTER_MS;
}

function getStorageValue(key: string) {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(key);
}

function setStorageValue(key: string, value: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, value);
}

function removeStorageValue(key: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(key);
}

async function hashPin(pin: string) {
  const input = `village-connect:${pin}`;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  return btoa(input);
}

export function getAppSecuritySettings(): AppSecuritySettings {
  return {
    biometricEnabled: getStorageValue(BIOMETRIC_ENABLED_KEY) === 'true',
    pinEnabled: Boolean(getStorageValue(PIN_HASH_KEY)),
  };
}

export function setBiometricLockEnabled(enabled: boolean) {
  if (enabled) {
    setStorageValue(BIOMETRIC_ENABLED_KEY, 'true');
  } else {
    removeStorageValue(BIOMETRIC_ENABLED_KEY);
  }
}

export async function setPinLock(pin: string) {
  if (!isAppLockSupported()) return;
  setStorageValue(PIN_HASH_KEY, await hashPin(pin));
  markAppUnlocked();
}

export function clearPinLock() {
  removeStorageValue(PIN_HASH_KEY);
}

export async function verifyAppPin(pin: string) {
  const storedHash = getStorageValue(PIN_HASH_KEY);
  if (!storedHash) return false;
  const isValid = storedHash === await hashPin(pin);
  if (isValid) markAppUnlocked();
  return isValid;
}

export async function authenticateWithDeviceSecurity() {
  if (!isBiometricSupported()) return false;

  const plugin = getBiometricPlugin();
  if (!plugin) return false;

  let availability: { available: boolean; status?: number; apiLevel?: number };
  try {
    availability = await plugin.isAvailable();
  } catch {
    return false;
  }

  if (!availability.available) return false;

  let result: { authenticated: boolean };
  try {
    result = await plugin.authenticate({
      title: 'Unlock Village Connect',
      subtitle: 'Use fingerprint or device screen lock',
    });
  } catch {
    return false;
  }

  if (result.authenticated && typeof window !== 'undefined') {
    markAppUnlocked();
  }

  return result.authenticated;
}

export async function unlockAppWithDeviceSecurity() {
  const settings = getAppSecuritySettings();
  if (!settings.biometricEnabled || !isBiometricSupported()) return false;
  return authenticateWithDeviceSecurity();
}

export function markAppUnlocked() {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LAST_UNLOCK_KEY, String(Date.now()));
  window.localStorage.removeItem(LAST_BACKGROUND_KEY);
}

export function markAppLocked() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(LAST_UNLOCK_KEY);
}

export function markAppBackgrounded() {
  if (typeof window === 'undefined' || !shouldUseAppLock()) return;
  window.localStorage.setItem(LAST_BACKGROUND_KEY, String(Date.now()));
}
