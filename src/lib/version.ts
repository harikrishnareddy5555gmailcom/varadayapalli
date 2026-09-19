import { useState, useEffect } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { getAppPlatform, type AppPlatform } from '@/lib/platform';

export interface AppVersionInfo {
  appName: string;
  nativeVersion: string;
  nativeBuild: string;
  webVersion: string;
  apiVersion: string;
  platform: AppPlatform;
  isNative: boolean;
  environment: 'production' | 'development';
}

/**
 * Single source of truth for Web/Frontend Bundle and API contract version.
 * - WEB_BUNDLE_VERSION: Incremented with frontend releases / OTA updates.
 * - API_COMPATIBILITY_VERSION: Active database/RPC API contract schema.
 * - FALLBACK_NATIVE_VERSION / BUILD: Matches the current production Android build.gradle.
 */
export const WEB_BUNDLE_VERSION = import.meta.env.VITE_WEB_BUNDLE_VERSION || '2026.09.19.1';
export const API_COMPATIBILITY_VERSION = 'v1';
export const FALLBACK_NATIVE_VERSION = '1.0.511';
export const FALLBACK_NATIVE_BUILD = '511';
export const APP_DISPLAY_NAME = 'Varadayapalli Village Connect';

/**
 * Resolves the currently active web bundle version (either the baseline or the confirmed OTA version).
 */
export function getActiveWebBundleVersion(): string {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem('vc_ota_state');
      if (raw) {
        const parsed = JSON.parse(raw) as { currentVersion?: string };
        if (parsed?.currentVersion && typeof parsed.currentVersion === 'string') {
          return parsed.currentVersion;
        }
      }
    } catch {
      // Fall back to baseline
    }
  }
  return WEB_BUNDLE_VERSION;
}

let cachedVersionInfo: AppVersionInfo | null = null;

/**
 * Returns complete version information asynchronously.
 * When running in native mobile shell (Android or future iOS), it queries @capacitor/app directly
 * to ensure 100% accurate native package version and build number.
 */
export async function getAppVersionInfo(): Promise<AppVersionInfo> {
  if (cachedVersionInfo) return cachedVersionInfo;

  const platform = getAppPlatform();
  const isNative = Capacitor.isNativePlatform();
  let nativeVersion = FALLBACK_NATIVE_VERSION;
  let nativeBuild = FALLBACK_NATIVE_BUILD;
  let appName = APP_DISPLAY_NAME;

  if (isNative) {
    try {
      const info = await App.getInfo();
      if (info.version) nativeVersion = info.version;
      if (info.build) nativeBuild = info.build;
      if (info.name) appName = info.name;
    } catch {
      // Retain fallback constants if plugin unavailable
    }
  } else {
    nativeVersion = 'Web Browser';
    nativeBuild = '';
  }

  cachedVersionInfo = {
    appName,
    nativeVersion,
    nativeBuild,
    webVersion: getActiveWebBundleVersion(),
    apiVersion: API_COMPATIBILITY_VERSION,
    platform,
    isNative,
    environment: import.meta.env.PROD ? 'production' : 'development',
  };

  return cachedVersionInfo;
}

/**
 * Synchronous snapshot of version info for zero-latency initial UI rendering.
 */
export function getAppVersionSnapshot(): AppVersionInfo {
  if (cachedVersionInfo) return cachedVersionInfo;

  const platform = getAppPlatform();
  const isNative = Capacitor.isNativePlatform();

  return {
    appName: APP_DISPLAY_NAME,
    nativeVersion: isNative ? FALLBACK_NATIVE_VERSION : 'Web Browser',
    nativeBuild: isNative ? FALLBACK_NATIVE_BUILD : '',
    webVersion: getActiveWebBundleVersion(),
    apiVersion: API_COMPATIBILITY_VERSION,
    platform,
    isNative,
    environment: import.meta.env.PROD ? 'production' : 'development',
  };
}

/**
 * React hook to access version info with live native resolution.
 */
export function useAppVersion(): AppVersionInfo {
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo>(getAppVersionSnapshot);

  useEffect(() => {
    let isMounted = true;
    getAppVersionInfo().then((info) => {
      if (isMounted) setVersionInfo(info);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  return versionInfo;
}
