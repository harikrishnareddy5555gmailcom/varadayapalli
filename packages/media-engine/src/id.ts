/**
 * Universal Media Engine (VME) - Branded ID System
 * Strongly typed, serializable, provider-independent nominal identifiers.
 */

declare const brandSymbol: unique symbol;

export type Branded<T, B extends string> = T & { readonly [brandSymbol]: B };

export type MediaAssetId = Branded<string, 'MediaAssetId'>;
export type MediaArtifactId = Branded<string, 'MediaArtifactId'>;
export type MediaOperationId = Branded<string, 'MediaOperationId'>;
export type ProcessingPlanId = Branded<string, 'ProcessingPlanId'>;
export type UploadJobId = Branded<string, 'UploadJobId'>;
export type QueueJobId = Branded<string, 'QueueJobId'>;
export type StorageReferenceId = Branded<string, 'StorageReferenceId'>;
export type RepresentationSetId = Branded<string, 'RepresentationSetId'>;
export type RepresentationId = Branded<string, 'RepresentationId'>;
export type EventId = Branded<string, 'EventId'>;

export function createMediaAssetId(id: string): MediaAssetId {
  return id as MediaAssetId;
}

export function createMediaArtifactId(id: string): MediaArtifactId {
  return id as MediaArtifactId;
}

export function createMediaOperationId(id: string): MediaOperationId {
  return id as MediaOperationId;
}

export function createProcessingPlanId(id: string): ProcessingPlanId {
  return id as ProcessingPlanId;
}

export function createUploadJobId(id: string): UploadJobId {
  return id as UploadJobId;
}

export function createQueueJobId(id: string): QueueJobId {
  return id as QueueJobId;
}

export function createStorageReferenceId(id: string): StorageReferenceId {
  return id as StorageReferenceId;
}

export function createRepresentationSetId(id: string): RepresentationSetId {
  return id as RepresentationSetId;
}

export function createRepresentationId(id: string): RepresentationId {
  return id as RepresentationId;
}

export function createEventId(id: string): EventId {
  return id as EventId;
}
