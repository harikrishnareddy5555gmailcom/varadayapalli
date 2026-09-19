/**
 * Utility functions for version comparison and compatibility checks.
 * Supports both Semantic Versioning (e.g., 1.0.511) and Date-based versioning (e.g., 2026.09.19.1).
 */

/**
 * Normalizes version strings by trimming and stripping leading 'v' or 'V'.
 */
export function normalizeVersion(version: string): string {
  return (version || '').trim().replace(/^[vV]/, '');
}

/**
 * Compares two version strings (e.g. '1.0.511' vs '1.0.512' or '2026.09.18.1' vs '2026.09.19.1').
 * Returns:
 *   1 if v1 > v2 (v1 is newer than v2)
 *  -1 if v1 < v2 (v1 is older than v2)
 *   0 if v1 === v2 (equal)
 */
export function compareVersions(v1: string, v2: string): number {
  const norm1 = normalizeVersion(v1);
  const norm2 = normalizeVersion(v2);

  if (norm1 === norm2) return 0;
  if (!norm1 && norm2) return -1;
  if (norm1 && !norm2) return 1;

  const parts1 = norm1.split(/[.-]/);
  const parts2 = norm2.split(/[.-]/);

  const maxLength = Math.max(parts1.length, parts2.length);

  for (let i = 0; i < maxLength; i++) {
    const p1 = parts1[i];
    const p2 = parts2[i];

    // If one side has ended
    if (p1 === undefined) {
      const num2 = Number(p2);
      return !Number.isNaN(num2) && num2 > 0 ? -1 : 0;
    }
    if (p2 === undefined) {
      const num1 = Number(p1);
      return !Number.isNaN(num1) && num1 > 0 ? 1 : 0;
    }

    const num1 = Number(p1);
    const num2 = Number(p2);

    const isNum1 = !Number.isNaN(num1);
    const isNum2 = !Number.isNaN(num2);

    if (isNum1 && isNum2) {
      if (num1 > num2) return 1;
      if (num1 < num2) return -1;
    } else {
      const cmp = p1.localeCompare(p2);
      if (cmp !== 0) return cmp > 0 ? 1 : -1;
    }
  }

  return 0;
}

/**
 * Returns true if candidateVersion is strictly newer than currentVersion.
 */
export function isNewerVersion(candidateVersion: string, currentVersion: string): boolean {
  return compareVersions(candidateVersion, currentVersion) > 0;
}

/**
 * Checks whether nativeVersion satisfies the minimum required native version.
 */
export function isNativeCompatible(nativeVersion: string, minNativeVersion: string): boolean {
  if (!minNativeVersion) return true;
  return compareVersions(nativeVersion, minNativeVersion) >= 0;
}
