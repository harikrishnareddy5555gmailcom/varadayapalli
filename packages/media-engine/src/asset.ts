/**
 * Universal Media Engine (VME) - MediaAsset Contract
 * Logical media entity contract, independent of physical storage and execution handles.
 */

import type { MediaAssetId, RepresentationSetId } from './id.js';
import type { MediaSource } from './source.js';

export interface MediaAsset {
  readonly id: MediaAssetId;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly source: MediaSource;
  readonly representationSetId?: RepresentationSetId;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
