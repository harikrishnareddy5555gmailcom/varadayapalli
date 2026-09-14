/**
 * Universal Media Engine (VME) - Artifact Builder
 * Builds MediaArtifact objects and constructs ProcessingResult with full provenance metadata.
 */

import type { ArtifactRole, MediaArtifact } from '../../artifact.js';
import { createMediaArtifactId } from '../../id.js';
import type { OperationContext } from '../../orchestration/context.js';
import type { ProcessingPlan } from '../../plan.js';
import type { ProcessingMetrics, ProcessingResult } from '../../result.js';
import type { OutputPayload } from '../../source.js';

export interface ArtifactBuildInput {
  readonly plan: ProcessingPlan;
  readonly context: OperationContext;
  readonly actualFormat: string;
  readonly actualSizeBytes: number;
  readonly actualResolution?: { readonly width: number; readonly height: number };
  readonly actualBitrateBps?: number;
  readonly actualDurationSeconds?: number;
  readonly executionTimeMs: number;
  readonly payload?: OutputPayload;
  readonly role?: ArtifactRole;
  readonly warnings?: readonly string[];
}

export class ArtifactBuilder {
  static buildResult(input: ArtifactBuildInput): ProcessingResult {
    const artifactId = createMediaArtifactId(`art_${input.context.operationId}`);
    const sourceMime = input.plan.targetOutputs[0]?.format ?? 'mp4';
    const isImage = sourceMime.startsWith('image/') || input.actualFormat.startsWith('image/');
    const isAudio = sourceMime.startsWith('audio/') || input.actualFormat.startsWith('audio/');
    const role: ArtifactRole =
      input.role ?? (isImage ? 'thumbnail' : isAudio ? 'audio' : 'processed');

    const artifact: MediaArtifact = {
      id: artifactId,
      role,
      mimeType: input.actualFormat.includes('/')
        ? input.actualFormat
        : isImage
          ? `image/${input.actualFormat}`
          : isAudio
            ? `audio/${input.actualFormat}`
            : `video/${input.actualFormat}`,
      sizeBytes: input.actualSizeBytes,
      provenance: {
        assetId: input.context.assetId,
        producingOperationId: input.context.operationId,
        processingPlanId: input.plan.id,
        createdAt: new Date().toISOString(),
        version: 1,
      },
      ...(input.payload !== undefined ? { payload: input.payload } : {}),
      metadata: {
        ...(input.actualResolution ? { resolution: input.actualResolution } : {}),
        ...(input.actualDurationSeconds !== undefined
          ? { durationSeconds: input.actualDurationSeconds }
          : {}),
        ...(input.actualBitrateBps !== undefined ? { bitrateBps: input.actualBitrateBps } : {}),
      },
    };

    const metrics: ProcessingMetrics = {
      executionTimeMs: input.executionTimeMs,
    };

    return {
      operationId: input.context.operationId,
      planId: input.plan.id,
      producedArtifacts: [artifact],
      actualFormat: input.actualFormat,
      ...(input.actualResolution ? { actualResolution: input.actualResolution } : {}),
      ...(input.actualBitrateBps !== undefined ? { actualBitrateBps: input.actualBitrateBps } : {}),
      ...(input.actualDurationSeconds !== undefined
        ? { actualDurationSeconds: input.actualDurationSeconds }
        : {}),
      processingMetrics: metrics,
      warnings: input.warnings ?? [],
    };
  }
}
