import { Capacitor } from '@capacitor/core';

export type AppPlatform = 'android' | 'ios' | 'web';

/**
 * Normalized platform identifier
 * Returns 'android', 'ios', or 'web'
 */
export function getAppPlatform(): AppPlatform {
  const platform = Capacitor.getPlatform();
  if (platform === 'android') return 'android';
  if (platform === 'ios') return 'ios';
  return 'web';
}

/**
 * Returns true if running inside a native mobile container (Android or iOS)
 */
export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Returns true if running on Android native container
 */
export function isAndroid(): boolean {
  return getAppPlatform() === 'android';
}

/**
 * Returns true if running on iOS native container (prepared for future iOS release)
 */
export function isIOS(): boolean {
  return getAppPlatform() === 'ios';
}

/**
 * Returns true if running in a standard web browser
 */
export function isWeb(): boolean {
  return getAppPlatform() === 'web';
}

export interface PlatformCapabilities {
  hasNativeFileSystem: boolean;
  hasNativePush: boolean;
  hasNativeBiometrics: boolean;
  hasNativeShare: boolean;
  hasNativeBackHandler: boolean;
}

/**
 * Inspects device platform capabilities safely without throwing on unsupported platforms
 */
export function getPlatformCapabilities(): PlatformCapabilities {
  const isNative = isNativePlatform();
  const platform = getAppPlatform();

  return {
    hasNativeFileSystem: isNative,
    hasNativePush: isNative,
    // Note: Android currently has custom BiometricAuth plugin; iOS will use LocalAuthentication when native shell is created
    hasNativeBiometrics: platform === 'android',
    hasNativeShare: typeof navigator !== 'undefined' && 'share' in navigator,
    hasNativeBackHandler: platform === 'android',
  };
}
