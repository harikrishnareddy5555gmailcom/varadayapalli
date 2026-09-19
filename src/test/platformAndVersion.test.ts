import { describe, it, expect, vi } from 'vitest';
import { getAppPlatform, isNativePlatform, isAndroid, isIOS, isWeb, getPlatformCapabilities } from '@/lib/platform';
import {
  getAppVersionInfo,
  getAppVersionSnapshot,
  WEB_BUNDLE_VERSION,
  API_COMPATIBILITY_VERSION,
  FALLBACK_NATIVE_VERSION,
  FALLBACK_NATIVE_BUILD,
  APP_DISPLAY_NAME,
} from '@/lib/version';

describe('Phase 1 Platform Abstraction (src/lib/platform.ts)', () => {
  it('identifies platform correctly', () => {
    const platform = getAppPlatform();
    expect(['android', 'ios', 'web']).toContain(platform);
  });

  it('provides platform boolean flags without throwing', () => {
    expect(typeof isNativePlatform()).toBe('boolean');
    expect(typeof isAndroid()).toBe('boolean');
    expect(typeof isIOS()).toBe('boolean');
    expect(typeof isWeb()).toBe('boolean');
  });

  it('exposes platform capabilities safely', () => {
    const caps = getPlatformCapabilities();
    expect(caps).toHaveProperty('hasNativeFileSystem');
    expect(caps).toHaveProperty('hasNativePush');
    expect(caps).toHaveProperty('hasNativeBiometrics');
    expect(caps).toHaveProperty('hasNativeShare');
    expect(caps).toHaveProperty('hasNativeBackHandler');
  });
});

describe('Phase 1 Centralized Version Architecture (src/lib/version.ts)', () => {
  it('returns synchronous snapshot with accurate fallback versions', () => {
    const snapshot = getAppVersionSnapshot();
    expect(snapshot.appName).toBe(APP_DISPLAY_NAME);
    expect(snapshot.webVersion).toBe(WEB_BUNDLE_VERSION);
    expect(snapshot.apiVersion).toBe(API_COMPATIBILITY_VERSION);
    expect(['production', 'development']).toContain(snapshot.environment);
  });

  it('returns full version info asynchronously', async () => {
    const info = await getAppVersionInfo();
    expect(info).toBeDefined();
    expect(info.webVersion).toBe(WEB_BUNDLE_VERSION);
    expect(info.apiVersion).toBe('v1');
    expect(info.nativeVersion).toBeTruthy();
  });

  it('exposes constants matching current Android build.gradle', () => {
    expect(FALLBACK_NATIVE_VERSION).toBe('1.0.511');
    expect(FALLBACK_NATIVE_BUILD).toBe('511');
  });
});
