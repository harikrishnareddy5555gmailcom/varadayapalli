/**
 * Universal Media Engine (VME) - Representation Identity (V2.4)
 * Canonical compound key generation, identity validation, and nominal identifier helpers.
 * Pure platform-agnostic TypeScript.
 */

import type { MediaAssetId, RepresentationId } from '../id.js';
import type { RepresentationIdentity } from './representation-types.js';

export class RepresentationIdentityHelper {
  /**
   * Generates a stable canonical compound key for a representation.
   * Format: `${assetId}:${representationId}:v${version}`
   */
  static formatCanonicalKey(identity: RepresentationIdentity): string {
    RepresentationIdentityHelper.validateIdentity(identity);
    return `${identity.assetId}:${identity.representationId}:v${Math.floor(identity.version)}`;
  }

  /**
   * Validates representation identity fields.
   */
  static validateIdentity(identity: RepresentationIdentity): void {
    if (!identity) {
      throw new Error('Representation identity is required');
    }
    if (!identity.assetId || typeof identity.assetId !== 'string' || identity.assetId.trim() === '') {
      throw new Error('Representation identity requires a valid non-empty assetId');
    }
    if (!identity.representationId || typeof identity.representationId !== 'string' || identity.representationId.trim() === '') {
      throw new Error('Representation identity requires a valid non-empty representationId');
    }
    if (
      typeof identity.version !== 'number' ||
      !Number.isFinite(identity.version) ||
      identity.version < 1 ||
      !Number.isInteger(identity.version)
    ) {
      throw new Error(`Representation version must be a positive integer >= 1, received: ${identity.version}`);
    }
  }

  /**
   * Parses a canonical representation key into its composite identifiers.
   */
  static parseCanonicalKey(key: string): { assetId: MediaAssetId; representationId: RepresentationId; version: number } {
    if (!key || typeof key !== 'string') {
      throw new Error('Canonical key must be a valid non-empty string');
    }
    const parts = key.split(':');
    if (parts.length < 3) {
      throw new Error(`Invalid canonical key format: "${key}". Expected "assetId:representationId:vVersion"`);
    }

    const versionStr = parts[parts.length - 1];
    if (!versionStr?.startsWith('v')) {
      throw new Error(`Invalid canonical key version component: "${versionStr}"`);
    }

    const versionNum = parseInt(versionStr.slice(1), 10);
    if (!Number.isFinite(versionNum) || versionNum < 1) {
      throw new Error(`Invalid version number in canonical key: "${versionStr}"`);
    }

    const representationId = parts[parts.length - 2] as RepresentationId;
    const assetId = parts.slice(0, parts.length - 2).join(':') as MediaAssetId;

    return {
      assetId,
      representationId,
      version: versionNum,
    };
  }
}
