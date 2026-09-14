/**
 * Universal Media Engine (VME) - Forensic Frame Accounting & Transformation Invariants
 * Stage-by-stage frame & audio unit accounting, loss/duplication/reordering detection,
 * and transformation-aware reconciliation.
 */

export type TransformationCategory =
  | 'NO_OP_TRANSCODE'
  | 'SPATIAL_RESCALE'
  | 'TRIM'
  | 'FRAME_RATE_CONVERSION'
  | 'CUSTOM_TRANSFORMATION';

export interface VideoStageAccounting {
  readonly sourceSamples: number;
  readonly decodedFrames: number;
  readonly queuedFrames: number;
  readonly dequeuedFrames: number;
  readonly processedFrames: number;
  readonly encodedSamples: number;
  readonly muxedSamples: number;
  readonly unexplainedLoss: number;
  readonly unexplainedDuplication: number;
  readonly unexplainedReordering: number;
}

export interface AudioStageAccounting {
  readonly sourceSamples: number;
  readonly decodedUnits: number;
  readonly processedUnits: number;
  readonly encodedSamples: number;
  readonly muxedSamples: number;
  readonly unexplainedLoss: number;
  readonly unexplainedDuplication: number;
  readonly unexplainedReordering: number;
}

export interface TransformationInvariantDescriptor {
  readonly category: TransformationCategory;
  readonly isTemporalCardinalityPreserved: boolean;
  readonly expectedSourceVideoSamples: number;
  readonly expectedOutputVideoSamples: number;
  readonly expectedSourceAudioSamples?: number | undefined;
  readonly expectedOutputAudioSamples?: number | undefined;
  readonly description?: string | undefined;
}

export interface ForensicAccountingReport {
  readonly operationId: string;
  readonly transformation: TransformationCategory;
  readonly video: VideoStageAccounting;
  readonly audio: AudioStageAccounting;
  readonly isReconciled: boolean;
  readonly reconciliationDetails: readonly string[];
  readonly lastSuccessfulStage: string;
  readonly isCompleted: boolean;
  readonly isCancelled: boolean;
  readonly timestamp: string;
}

export class TransformationInvariant {
  readonly category: TransformationCategory;
  readonly isTemporalCardinalityPreserved: boolean;
  readonly expectedSourceVideoSamples: number;
  readonly expectedOutputVideoSamples: number;
  readonly expectedSourceAudioSamples: number;
  readonly expectedOutputAudioSamples: number;
  readonly description: string;

  constructor(init: TransformationInvariantDescriptor) {
    this.category = init.category;
    this.isTemporalCardinalityPreserved = init.isTemporalCardinalityPreserved;
    this.expectedSourceVideoSamples = init.expectedSourceVideoSamples;
    this.expectedOutputVideoSamples = init.expectedOutputVideoSamples;
    this.expectedSourceAudioSamples = init.expectedSourceAudioSamples ?? 0;
    this.expectedOutputAudioSamples = init.expectedOutputAudioSamples ?? 0;
    this.description =
      init.description ??
      `Transformation ${init.category} (Video: ${this.expectedSourceVideoSamples} -> ${this.expectedOutputVideoSamples}, Audio: ${this.expectedSourceAudioSamples} -> ${this.expectedOutputAudioSamples})`;
  }

  static createNoOpTranscode(totalSourceVideoSamples: number, totalSourceAudioSamples = 0): TransformationInvariant {
    return new TransformationInvariant({
      category: 'NO_OP_TRANSCODE',
      isTemporalCardinalityPreserved: true,
      expectedSourceVideoSamples: totalSourceVideoSamples,
      expectedOutputVideoSamples: totalSourceVideoSamples,
      expectedSourceAudioSamples: totalSourceAudioSamples,
      expectedOutputAudioSamples: totalSourceAudioSamples,
      description: `No-op / quality compression transcode preserving exact 1:1 frame cardinality (${totalSourceVideoSamples} frames)`,
    });
  }

  static createSpatialRescale(
    totalSourceVideoSamples: number,
    totalSourceAudioSamples = 0,
    dimensions?: { from: { width: number; height: number }; to: { width: number; height: number } },
  ): TransformationInvariant {
    const dimDesc = dimensions ? ` from ${dimensions.from.width}x${dimensions.from.height} to ${dimensions.to.width}x${dimensions.to.height}` : '';
    return new TransformationInvariant({
      category: 'SPATIAL_RESCALE',
      isTemporalCardinalityPreserved: true,
      expectedSourceVideoSamples: totalSourceVideoSamples,
      expectedOutputVideoSamples: totalSourceVideoSamples,
      expectedSourceAudioSamples: totalSourceAudioSamples,
      expectedOutputAudioSamples: totalSourceAudioSamples,
      description: `Spatial rescaling${dimDesc} preserving temporal cardinality (${totalSourceVideoSamples} frames)`,
    });
  }

  static createTrim(
    sourceVideoSamples: number,
    expectedSegmentVideoSamples: number,
    sourceAudioSamples = 0,
    expectedSegmentAudioSamples = 0,
  ): TransformationInvariant {
    return new TransformationInvariant({
      category: 'TRIM',
      isTemporalCardinalityPreserved: false,
      expectedSourceVideoSamples: sourceVideoSamples,
      expectedOutputVideoSamples: expectedSegmentVideoSamples,
      expectedSourceAudioSamples: sourceAudioSamples,
      expectedOutputAudioSamples: expectedSegmentAudioSamples,
      description: `Segment trim selecting ${expectedSegmentVideoSamples}/${sourceVideoSamples} video frames and ${expectedSegmentAudioSamples}/${sourceAudioSamples} audio samples`,
    });
  }

  static createFrameRateConversion(
    sourceVideoSamples: number,
    expectedTargetVideoSamples: number,
    sourceAudioSamples = 0,
  ): TransformationInvariant {
    return new TransformationInvariant({
      category: 'FRAME_RATE_CONVERSION',
      isTemporalCardinalityPreserved: false,
      expectedSourceVideoSamples: sourceVideoSamples,
      expectedOutputVideoSamples: expectedTargetVideoSamples,
      expectedSourceAudioSamples: sourceAudioSamples,
      expectedOutputAudioSamples: sourceAudioSamples,
      description: `Frame rate conversion targeting ${expectedTargetVideoSamples} output frames from ${sourceVideoSamples} source frames`,
    });
  }

  static createCustom(
    category: TransformationCategory,
    sourceVideoSamples: number,
    expectedOutputVideoSamples: number,
    sourceAudioSamples = 0,
    expectedOutputAudioSamples = 0,
    description?: string,
  ): TransformationInvariant {
    return new TransformationInvariant({
      category,
      isTemporalCardinalityPreserved: sourceVideoSamples === expectedOutputVideoSamples,
      expectedSourceVideoSamples: sourceVideoSamples,
      expectedOutputVideoSamples: expectedOutputVideoSamples,
      expectedSourceAudioSamples: sourceAudioSamples,
      expectedOutputAudioSamples: expectedOutputAudioSamples,
      ...(description !== undefined ? { description } : {}),
    });
  }

  evaluate(video: VideoStageAccounting, audio: AudioStageAccounting): { isReconciled: boolean; issues: string[] } {
    const issues: string[] = [];

    // 1. Evaluate Video Cardinality
    if (this.isTemporalCardinalityPreserved) {
      if (video.sourceSamples !== this.expectedSourceVideoSamples) {
        issues.push(`Video source sample count (${video.sourceSamples}) does not match expected invariant (${this.expectedSourceVideoSamples})`);
      }
      if (video.muxedSamples !== this.expectedOutputVideoSamples) {
        issues.push(`Video muxed sample count (${video.muxedSamples}) does not match expected output invariant (${this.expectedOutputVideoSamples})`);
      }
      if (video.decodedFrames !== video.sourceSamples) {
        issues.push(`Video decoded frame count (${video.decodedFrames}) does not match source samples (${video.sourceSamples})`);
      }
      if (video.processedFrames !== video.decodedFrames) {
        issues.push(`Video processed frame count (${video.processedFrames}) does not match decoded frames (${video.decodedFrames})`);
      }
      if (video.encodedSamples !== video.processedFrames) {
        issues.push(`Video encoded sample count (${video.encodedSamples}) does not match processed frames (${video.processedFrames})`);
      }
    } else {
      // Transformation with legitimate temporal change
      if (video.muxedSamples !== this.expectedOutputVideoSamples) {
        issues.push(`Transformed video muxed sample count (${video.muxedSamples}) deviates from expected output (${this.expectedOutputVideoSamples})`);
      }
    }

    if (video.unexplainedLoss > 0) {
      issues.push(`Video accounting detected ${video.unexplainedLoss} unexplained lost frame(s)`);
    }
    if (video.unexplainedDuplication > 0) {
      issues.push(`Video accounting detected ${video.unexplainedDuplication} unexplained duplicate frame(s)`);
    }
    if (video.unexplainedReordering > 0) {
      issues.push(`Video accounting detected ${video.unexplainedReordering} unexplained frame reordering anomaly(ies)`);
    }

    // 2. Evaluate Audio Cardinality if audio expected
    if (this.expectedSourceAudioSamples > 0) {
      if (audio.sourceSamples !== this.expectedSourceAudioSamples) {
        issues.push(`Audio source sample count (${audio.sourceSamples}) does not match expected invariant (${this.expectedSourceAudioSamples})`);
      }
      if (this.isTemporalCardinalityPreserved && audio.muxedSamples !== this.expectedOutputAudioSamples) {
        issues.push(`Audio muxed sample count (${audio.muxedSamples}) does not match expected output invariant (${this.expectedOutputAudioSamples})`);
      }
      if (audio.unexplainedLoss > 0) {
        issues.push(`Audio accounting detected ${audio.unexplainedLoss} unexplained lost audio sample(s)`);
      }
      if (audio.unexplainedDuplication > 0) {
        issues.push(`Audio accounting detected ${audio.unexplainedDuplication} unexplained duplicate audio sample(s)`);
      }
      if (audio.unexplainedReordering > 0) {
        issues.push(`Audio accounting detected ${audio.unexplainedReordering} unexplained audio sample reordering anomaly(ies)`);
      }
    }

    return {
      isReconciled: issues.length === 0,
      issues,
    };
  }
}

export class ForensicFrameTracker {
  private readonly _operationId: string;

  // Video Stage Counters
  private _sourceVideoSamples = 0;
  private _decodedVideoFrames = 0;
  private _queuedVideoFrames = 0;
  private _dequeuedVideoFrames = 0;
  private _processedVideoFrames = 0;
  private _encodedVideoSamples = 0;
  private _muxedVideoSamples = 0;

  // Audio Stage Counters
  private _sourceAudioSamples = 0;
  private _decodedAudioUnits = 0;
  private _processedAudioUnits = 0;
  private _encodedAudioSamples = 0;
  private _muxedAudioSamples = 0;

  // Anomaly Registers
  private _unexplainedVideoLoss = 0;
  private _unexplainedVideoDuplication = 0;
  private _unexplainedVideoReordering = 0;

  private _unexplainedAudioLoss = 0;
  private _unexplainedAudioDuplication = 0;
  private _unexplainedAudioReordering = 0;

  // Sequence and Monotonicity Tracking
  private readonly _seenVideoFrameIds = new Set<string>();
  private readonly _seenVideoPts = new Set<number>();
  private _lastVideoDtsUs = -1;
  private _lastVideoPtsUs = -1;

  private readonly _seenAudioPts = new Set<number>();
  private _lastAudioPtsUs = -1;

  // Operational State
  private _lastSuccessfulStage = 'INIT';
  private _isCompleted = false;
  private _isCancelled = false;

  constructor(operationId = 'op_forensic_accounting') {
    this._operationId = operationId;
  }

  // --- Video Lifecycle Events ---

  onSourceVideoSample(_index: number, _ptsUs: number, dtsUs?: number): void {
    this._sourceVideoSamples += 1;
    this._lastSuccessfulStage = 'SOURCE_DEMUX';

    if (dtsUs !== undefined) {
      if (this._lastVideoDtsUs >= 0 && dtsUs < this._lastVideoDtsUs) {
        this._unexplainedVideoReordering += 1;
      }
      this._lastVideoDtsUs = dtsUs;
    }
  }

  onDecodedVideoFrame(id: string, ptsUs: number, _dtsUs?: number): void {
    this._decodedVideoFrames += 1;
    this._lastSuccessfulStage = 'VIDEO_DECODE';

    if (this._seenVideoFrameIds.has(id)) {
      this._unexplainedVideoDuplication += 1;
    } else {
      this._seenVideoFrameIds.add(id);
    }

    if (this._seenVideoPts.has(ptsUs)) {
      this._unexplainedVideoDuplication += 1;
    } else {
      this._seenVideoPts.add(ptsUs);
    }

    this._lastVideoPtsUs = ptsUs;
  }

  onQueuedVideoFrame(_id: string): void {
    this._queuedVideoFrames += 1;
    this._lastSuccessfulStage = 'FRAME_QUEUE';
  }

  onDequeuedVideoFrame(_id: string): void {
    this._dequeuedVideoFrames += 1;
    this._lastSuccessfulStage = 'FRAME_DEQUEUE';
  }

  onProcessedVideoFrame(_id: string): void {
    this._processedVideoFrames += 1;
    this._lastSuccessfulStage = 'FRAME_PROCESS';
  }

  onEncodedVideoSample(_id: string, _ptsUs: number): void {
    this._encodedVideoSamples += 1;
    this._lastSuccessfulStage = 'VIDEO_ENCODE';
  }

  onMuxedVideoSample(ptsUs: number): void {
    this._muxedVideoSamples += 1;
    this._lastSuccessfulStage = 'MUXING';

    if (this._lastVideoPtsUs >= 0 && ptsUs < this._lastVideoPtsUs && this._encodedVideoSamples > this._muxedVideoSamples) {
      // Handled legitimately if container format preserves DTS/PTS split
    }
  }

  // --- Audio Lifecycle Events ---

  onSourceAudioSample(_index: number, ptsUs: number): void {
    this._sourceAudioSamples += 1;
    this._lastSuccessfulStage = 'AUDIO_DEMUX';

    if (this._lastAudioPtsUs >= 0 && ptsUs < this._lastAudioPtsUs) {
      this._unexplainedAudioReordering += 1;
    }
    this._lastAudioPtsUs = ptsUs;
  }

  onDecodedAudioUnit(ptsUs: number): void {
    this._decodedAudioUnits += 1;
    this._lastSuccessfulStage = 'AUDIO_DECODE';

    if (this._seenAudioPts.has(ptsUs)) {
      this._unexplainedAudioDuplication += 1;
    } else {
      this._seenAudioPts.add(ptsUs);
    }
  }

  onProcessedAudioUnit(_ptsUs: number): void {
    this._processedAudioUnits += 1;
    this._lastSuccessfulStage = 'AUDIO_PROCESS';
  }

  onEncodedAudioSample(_ptsUs: number): void {
    this._encodedAudioSamples += 1;
    this._lastSuccessfulStage = 'AUDIO_ENCODE';
  }

  onMuxedAudioSample(_ptsUs: number): void {
    this._muxedAudioSamples += 1;
    this._lastSuccessfulStage = 'MUXING';
  }

  // --- Operational State Events ---

  onCancelled(lastStage = this._lastSuccessfulStage): void {
    this._isCancelled = true;
    this._lastSuccessfulStage = lastStage;
  }

  onError(lastStage: string, _error?: Error): void {
    this._lastSuccessfulStage = lastStage;
    this._isCompleted = false;
  }

  markCompleted(): void {
    this._isCompleted = true;
    this._lastSuccessfulStage = 'COMPLETED';
  }

  // --- Reconciliation & Report Generation ---

  generateReport(invariant: TransformationInvariant): ForensicAccountingReport {
    // Reconcile unexplained video loss
    if (invariant.isTemporalCardinalityPreserved) {
      const stageDeltas = [
        Math.max(0, this._sourceVideoSamples - this._decodedVideoFrames),
        Math.max(0, this._decodedVideoFrames - this._processedVideoFrames),
        Math.max(0, this._processedVideoFrames - this._encodedVideoSamples),
        Math.max(0, this._encodedVideoSamples - this._muxedVideoSamples),
      ];
      this._unexplainedVideoLoss = stageDeltas.reduce((a, b) => a + b, 0);

      const audioStageDeltas = [
        Math.max(0, this._sourceAudioSamples - this._decodedAudioUnits),
        Math.max(0, this._decodedAudioUnits - this._processedAudioUnits),
        Math.max(0, this._processedAudioUnits - this._encodedAudioSamples),
        Math.max(0, this._encodedAudioSamples - this._muxedAudioSamples),
      ];
      this._unexplainedAudioLoss = audioStageDeltas.reduce((a, b) => a + b, 0);
    }

    const videoAccounting: VideoStageAccounting = {
      sourceSamples: this._sourceVideoSamples,
      decodedFrames: this._decodedVideoFrames,
      queuedFrames: this._queuedVideoFrames,
      dequeuedFrames: this._dequeuedVideoFrames,
      processedFrames: this._processedVideoFrames,
      encodedSamples: this._encodedVideoSamples,
      muxedSamples: this._muxedVideoSamples,
      unexplainedLoss: this._unexplainedVideoLoss,
      unexplainedDuplication: this._unexplainedVideoDuplication,
      unexplainedReordering: this._unexplainedVideoReordering,
    };

    const audioAccounting: AudioStageAccounting = {
      sourceSamples: this._sourceAudioSamples,
      decodedUnits: this._decodedAudioUnits,
      processedUnits: this._processedAudioUnits,
      encodedSamples: this._encodedAudioSamples,
      muxedSamples: this._muxedAudioSamples,
      unexplainedLoss: this._unexplainedAudioLoss,
      unexplainedDuplication: this._unexplainedAudioDuplication,
      unexplainedReordering: this._unexplainedAudioReordering,
    };

    const evaluation = invariant.evaluate(videoAccounting, audioAccounting);

    return {
      operationId: this._operationId,
      transformation: invariant.category,
      video: videoAccounting,
      audio: audioAccounting,
      isReconciled: evaluation.isReconciled && !this._isCancelled && this._isCompleted,
      reconciliationDetails: evaluation.issues,
      lastSuccessfulStage: this._lastSuccessfulStage,
      isCompleted: this._isCompleted,
      isCancelled: this._isCancelled,
      timestamp: new Date().toISOString(),
    };
  }
}
