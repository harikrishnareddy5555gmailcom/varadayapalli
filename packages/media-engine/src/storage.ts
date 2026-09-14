/**
 * Universal Media Engine (VME) - Storage Contracts
 * Provider-agnostic storage reference and location abstractions.
 */

import type { StorageReferenceId } from './id.js';

export interface StorageLocation {
  readonly providerType: string;
  readonly pathOrKey: string;
  readonly bucketOrContainer?: string;
  readonly region?: string;
  readonly uri?: string;
}

export interface StorageReference {
  readonly id: StorageReferenceId;
  readonly location: StorageLocation;
  readonly sizeBytes?: number;
  readonly mimeType?: string;
  readonly checksum?: string;
  readonly createdAt: string;
}
