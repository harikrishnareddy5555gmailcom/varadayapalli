import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import * as fflate from 'fflate';
import { isAndroid, isNativePlatform } from '@/lib/platform';
import {
  API_COMPATIBILITY_VERSION,
  FALLBACK_NATIVE_BUILD,
  FALLBACK_NATIVE_VERSION,
  WEB_BUNDLE_VERSION,
  getAppVersionInfo,
} from '@/lib/version';
import { CapacitorWebView } from './capacitorWebView';
import type { OtaCheckResult, OtaManifest, OtaState } from './otaTypes';
import { compareVersions, isNativeCompatible, isNewerVersion } from './versionCompare';

export const OTA_STATE_KEY = 'vc_ota_state';
export const PRODUCTION_OTA_ORIGIN = 'https://varadayapalli.vercel.app';
export const MANIFEST_PATH = '/ota/manifest.json';
export const CHECK_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

function getInitialState(): OtaState {
  return {
    currentVersion: WEB_BUNDLE_VERSION,
    pendingVersion: null,
    failedVersions: [],
    bootAttemptCount: 0,
    lastCheckedTime: 0,
    status: 'idle',
    error: null,
  };
}

export function loadOtaState(): OtaState {
  if (typeof window === 'undefined') return getInitialState();
  try {
    const raw = window.localStorage.getItem(OTA_STATE_KEY);
    if (!raw) return getInitialState();
    const parsed = JSON.parse(raw) as Partial<OtaState>;
    return {
      ...getInitialState(),
      ...parsed,
      currentVersion: parsed.currentVersion || WEB_BUNDLE_VERSION,
      failedVersions: Array.isArray(parsed.failedVersions) ? parsed.failedVersions : [],
    };
  } catch {
    return getInitialState();
  }
}

export function saveOtaState(state: OtaState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OTA_STATE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('[OTA] Failed to save state to localStorage:', err);
  }
}

/**
 * Validates that an incoming bundle URL originates from the approved secure production origin.
 */
export function validateBundleUrl(url: string): string {
  try {
    const parsed = new URL(url, PRODUCTION_OTA_ORIGIN);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
      throw new Error(`Insecure protocol in bundle URL: ${parsed.protocol}`);
    }

    const isAllowedHost =
      parsed.hostname === 'varadayapalli.vercel.app' ||
      parsed.hostname === 'localhost' ||
      (typeof window !== 'undefined' && parsed.hostname === window.location.hostname);

    if (!isAllowedHost) {
      throw new Error(`Untrusted bundle host: ${parsed.hostname}`);
    }

    return parsed.href;
  } catch (err) {
    throw new Error(`Invalid bundle URL: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Computes the lowercase hex SHA-256 checksum of an ArrayBuffer.
 */
export async function computeSha256(data: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Converts a Uint8Array to a base64 string safely without stack limits.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  const CHUNK_SIZE = 8192;
  for (let i = 0; i < len; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, len));
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

/**
 * Checks for available OTA updates from the production manifest.
 * Safe to call at any time; returns no-op on web browsers or non-Android platforms.
 */
export async function checkForUpdates(force = false): Promise<OtaCheckResult> {
  if (!isNativePlatform() || !isAndroid()) {
    return { updateAvailable: false, reason: 'OTA updates are only active on native Android builds.' };
  }

  const state = loadOtaState();
  const now = Date.now();

  if (!force && now - state.lastCheckedTime < CHECK_COOLDOWN_MS) {
    return { updateAvailable: false, reason: 'Update check cooldown is currently active.' };
  }

  state.status = 'checking';
  saveOtaState(state);

  try {
    const manifestUrl = `${PRODUCTION_OTA_ORIGIN}${MANIFEST_PATH}?_t=${now}`;
    const response = await fetch(manifestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`Manifest request failed with status: ${response.status}`);
    }

    const manifest = (await response.json()) as OtaManifest;

    state.lastCheckedTime = now;

    // 1. Verify API compatibility schema
    if (manifest.apiCompatibilityVersion !== API_COMPATIBILITY_VERSION) {
      state.status = 'idle';
      saveOtaState(state);
      return {
        updateAvailable: false,
        reason: `API schema version mismatch (bundle requires ${manifest.apiCompatibilityVersion}, app uses ${API_COMPATIBILITY_VERSION}). Native update required.`,
      };
    }

    // 2. Verify Native Android package version & build number
    const appInfo = await getAppVersionInfo();
    const nativeVersion = appInfo.nativeVersion || FALLBACK_NATIVE_VERSION;
    const nativeBuild = Number(appInfo.nativeBuild || FALLBACK_NATIVE_BUILD);

    if (!isNativeCompatible(nativeVersion, manifest.minNativeVersion)) {
      state.status = 'idle';
      saveOtaState(state);
      return {
        updateAvailable: false,
        reason: `Native version ${nativeVersion} is below required minimum ${manifest.minNativeVersion}. Native update required.`,
      };
    }

    if (nativeBuild < manifest.minNativeBuild) {
      state.status = 'idle';
      saveOtaState(state);
      return {
        updateAvailable: false,
        reason: `Native build ${nativeBuild} is below required minimum ${manifest.minNativeBuild}. Native update required.`,
      };
    }

    // 3. Verify that version has not previously failed boot
    if (state.failedVersions.includes(manifest.version)) {
      state.status = 'idle';
      saveOtaState(state);
      return {
        updateAvailable: false,
        reason: `Version ${manifest.version} previously failed boot validation and was quarantined.`,
      };
    }

    // 4. Verify version is strictly newer than active version
    if (!isNewerVersion(manifest.version, state.currentVersion)) {
      state.status = 'idle';
      saveOtaState(state);
      return {
        updateAvailable: false,
        reason: `App is up-to-date (active: ${state.currentVersion}, manifest: ${manifest.version}).`,
      };
    }

    state.status = 'update_available';
    saveOtaState(state);

    return {
      updateAvailable: true,
      manifest,
    };
  } catch (err) {
    state.status = 'error';
    state.error = err instanceof Error ? err.message : String(err);
    saveOtaState(state);
    return {
      updateAvailable: false,
      reason: state.error,
    };
  }
}

/**
 * Downloads, verifies SHA-256 checksum, decompresses, and stages an OTA bundle.
 */
export async function downloadAndStageUpdate(
  manifest: OtaManifest,
  onProgress?: (step: string, progressRatio: number) => void,
): Promise<boolean> {
  if (!isNativePlatform() || !isAndroid()) {
    throw new Error('OTA bundle staging is only supported on native Android.');
  }

  const state = loadOtaState();
  state.status = 'downloading';
  state.error = null;
  saveOtaState(state);

  const targetVersion = manifest.version;
  const bundleDirectory = `ota_bundles/${targetVersion}`;

  try {
    const verifiedUrl = validateBundleUrl(manifest.bundleUrl);

    onProgress?.('Downloading bundle archive...', 0.1);
    const response = await fetch(verifiedUrl, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Failed to download bundle zip: HTTP ${response.status}`);
    }

    const zipBuffer = await response.arrayBuffer();
    onProgress?.('Verifying bundle integrity...', 0.4);

    state.status = 'verifying';
    saveOtaState(state);

    const actualSha256 = await computeSha256(zipBuffer);
    const expectedSha256 = manifest.sha256.toLowerCase().trim();

    if (actualSha256 !== expectedSha256) {
      throw new Error(
        `OTA integrity verification failed: expected SHA-256 ${expectedSha256}, got ${actualSha256}`,
      );
    }

    onProgress?.('Extracting application assets...', 0.6);
    state.status = 'extracting';
    saveOtaState(state);

    // Decompress the ZIP archive
    const zipBytes = new Uint8Array(zipBuffer);
    const unzipped = fflate.unzipSync(zipBytes);
    const filenames = Object.keys(unzipped);

    if (filenames.length === 0) {
      throw new Error('Decompressed bundle archive is empty.');
    }

    // Write extracted files into private internal app storage
    let writtenFiles = 0;
    for (const filename of filenames) {
      const fileBytes = unzipped[filename];
      // Skip directory placeholder entries
      if (filename.endsWith('/') || !fileBytes || fileBytes.length === 0) {
        continue;
      }

      const filePath = `${bundleDirectory}/${filename}`;
      const base64Data = uint8ArrayToBase64(fileBytes);

      await Filesystem.writeFile({
        path: filePath,
        directory: Directory.Data,
        data: base64Data,
        recursive: true,
      });

      writtenFiles += 1;
      if (writtenFiles % 10 === 0 || writtenFiles === filenames.length) {
        const ratio = 0.6 + 0.3 * (writtenFiles / filenames.length);
        onProgress?.(`Extracting files (${writtenFiles}/${filenames.length})...`, ratio);
      }
    }

    // Verify index.html exists in root of extracted bundle
    const indexPath = `${bundleDirectory}/index.html`;
    try {
      await Filesystem.stat({
        path: indexPath,
        directory: Directory.Data,
      });
    } catch {
      // Roll back created directory
      try {
        await Filesystem.rmdir({
          path: bundleDirectory,
          directory: Directory.Data,
          recursive: true,
        });
      } catch {}
      throw new Error('Extracted bundle is invalid: missing index.html at root.');
    }

    onProgress?.('Bundle staged and ready to activate', 1.0);
    state.status = 'ready_to_apply';
    saveOtaState(state);

    return true;
  } catch (err) {
    state.status = 'error';
    state.error = err instanceof Error ? err.message : String(err);
    saveOtaState(state);
    throw err;
  }
}

/**
 * Activates the staged OTA bundle by redirecting Capacitor WebView local base path.
 */
export async function applyOtaUpdate(manifest: OtaManifest): Promise<void> {
  if (!isNativePlatform() || !isAndroid()) return;

  const targetVersion = manifest.version;
  const bundleDirectory = `ota_bundles/${targetVersion}`;

  const state = loadOtaState();

  try {
    const dirInfo = await Filesystem.getUri({
      directory: Directory.Data,
      path: bundleDirectory,
    });

    const localFileSystemPath = dirInfo.uri.replace(/^file:\/\//, '');

    // Set server base path in running WebView and persist for future cold starts
    await CapacitorWebView.setServerBasePath({ path: localFileSystemPath });
    await CapacitorWebView.persistServerBasePath();

    state.pendingVersion = targetVersion;
    state.bootAttemptCount = 1;
    state.status = 'ready_to_apply';
    saveOtaState(state);
  } catch (err) {
    state.status = 'error';
    state.error = err instanceof Error ? err.message : String(err);
    saveOtaState(state);
    throw err;
  }
}

/**
 * Early startup boot guard.
 * Must be executed before rendering or as early as possible.
 * If a pending OTA version fails to boot twice in a row, rolls back to embedded APK assets.
 */
export async function initializeOtaBootGuard(): Promise<boolean> {
  if (!isNativePlatform() || !isAndroid()) return true;

  const state = loadOtaState();

  if (state.pendingVersion) {
    state.bootAttemptCount = (state.bootAttemptCount || 0) + 1;
    saveOtaState(state);

    if (state.bootAttemptCount > 2) {
      console.warn(
        `[OTA] Boot attempt threshold exceeded for version ${state.pendingVersion}. Initiating automatic rollback.`,
      );

      if (!state.failedVersions.includes(state.pendingVersion)) {
        state.failedVersions.push(state.pendingVersion);
      }

      const rolledBackVersion = state.pendingVersion;
      state.pendingVersion = null;
      state.bootAttemptCount = 0;
      state.status = 'error';
      state.error = `Rollback triggered: version ${rolledBackVersion} failed boot validation.`;
      saveOtaState(state);

      try {
        // Reset base path and switch back to embedded APK public assets
        await CapacitorWebView.setServerAssetPath({ path: 'public' });
        await CapacitorWebView.setServerBasePath({ path: '' });
        await CapacitorWebView.persistServerBasePath();
      } catch (err) {
        console.error('[OTA] Error resetting server base path during rollback:', err);
      }

      window.location.reload();
      return false;
    }
  }

  return true;
}

/**
 * Called once React mounts cleanly and the user interface is operational.
 * Confirms that the newly applied OTA version booted successfully and promotes it.
 */
export function confirmOtaBootSuccess(): void {
  if (!isNativePlatform() || !isAndroid()) return;

  const state = loadOtaState();

  if (state.pendingVersion) {
    console.info(`[OTA] Boot validation confirmed for OTA version: ${state.pendingVersion}`);
    const confirmedVersion = state.pendingVersion;
    state.currentVersion = confirmedVersion;
    state.pendingVersion = null;
    state.bootAttemptCount = 0;
    state.status = 'applied';
    state.error = null;
    saveOtaState(state);

    // Safely delete older bundles only after new bundle is confirmed operational
    void cleanupOldBundles(confirmedVersion);
  }
}

/**
 * Deletes older bundle directories, keeping only the active bundle to conserve storage.
 */
async function cleanupOldBundles(activeVersion: string): Promise<void> {
  try {
    const root = 'ota_bundles';
    const readdirResult = await Filesystem.readdir({
      directory: Directory.Data,
      path: root,
    });

    for (const file of readdirResult.files) {
      if (file.type === 'directory' && file.name !== activeVersion) {
        try {
          await Filesystem.rmdir({
            directory: Directory.Data,
            path: `${root}/${file.name}`,
            recursive: true,
          });
        } catch {
          // Ignore individual removal errors
        }
      }
    }
  } catch {
    // Directory may not exist yet or readdir failed
  }
}
