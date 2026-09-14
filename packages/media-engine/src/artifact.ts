/**
 * Universal Media Engine (VME) - MediaArtifact Contract
 * Physical or derived media product with complete provenance tracking.
 */

import type {
  MediaArtifactId,
  MediaAssetId,
  MediaOperationId,
  ProcessingPlanId,
  StorageReferenceId,
} from './id.js';
import type { OutputPayload } from './source.js';

export type ArtifactRole =
  | 'original'
  | 'processed'
  | 'thumbnail'
  | 'poster'
  | 'audio'
  | 'video'
  | 'rendition'
  | 'preview'
  | 'waveform'
  | 'subtitle'
  | 'ai_derived'
  | 'hdr'
  | '360';

export interface ArtifactProvenance {
  readonly assetId: MediaAssetId;
  readonly parentArtifactIds?: readonly MediaArtifactId[];
  readonly producingOperationId?: MediaOperationId;
  readonly processingPlanId?: ProcessingPlanId;
  readonly createdAt: string;
  readonly version: number;
}

export interface MediaArtifact {
  readonly id: MediaArtifactId;
  readonly role: ArtifactRole;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly provenance: ArtifactProvenance;
  readonly payload?: OutputPayload;
  readonly storageReferenceId?: StorageReferenceId;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
