/**
 * Types and interfaces for the Village Connect Hub OTA (Over-The-Air) update system.
 */

export interface OtaManifest {
  /** Bundle version string, typically formatted as YYYY.MM.DD.N */
  version: string;
  /** ISO timestamp of bundle release */
  releaseDate: string;
  /** Minimum required native Android version string, e.g. 1.0.511 */
  minNativeVersion: string;
  /** Minimum required native Android versionCode, e.g. 511 */
  minNativeBuild: number;
  /** Schema/API contract compatibility identifier, e.g. v1 */
  apiCompatibilityVersion: string;
  /** HTTPS URL to the bundle zip archive */
  bundleUrl: string;
  /** SHA-256 hash of the bundle zip archive in lowercase hex */
  sha256: string;
  /** Whether the update is mandatory or optional */
  mandatory?: boolean;
  /** Human-readable notes or list of improvements */
  changelog?: string | string[];
}

export type OtaStatus =
  | 'idle'
  | 'checking'
  | 'update_available'
  | 'downloading'
  | 'verifying'
  | 'extracting'
  | 'ready_to_apply'
  | 'applied'
  | 'error';

export interface OtaState {
  currentVersion: string;
  pendingVersion: string | null;
  failedVersions: string[];
  bootAttemptCount: number;
  lastCheckedTime: number;
  status: OtaStatus;
  error?: string | null;
}

export interface OtaCheckResult {
  updateAvailable: boolean;
  manifest?: OtaManifest;
  reason?: string;
}
