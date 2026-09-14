/**
 * Universal Media Engine (VME) - Planning Reasons (VME-2L)
 * Structured reason codes explaining why a processing plan or candidate was selected.
 */

export type PlanningReasonCode =
  | 'SOURCE_RESOLUTION'
  | 'SOURCE_FRAME_RATE'
  | 'SOURCE_BITRATE'
  | 'MOTION_COMPLEXITY'
  | 'SPATIAL_COMPLEXITY'
  | 'CONTENT_COMPLEXITY'
  | 'QUALITY_CONTRACT'
  | 'CALIBRATION_EVIDENCE_APPLIED'
  | 'CALIBRATION_EVIDENCE_NOT_APPLICABLE'
  | 'CAPABILITY_CONSTRAINT'
  | 'HARDWARE_PRESERVED_QUALITY'
  | 'REPLAN_ATTEMPT_2'
  | 'REPLAN_REASON_VISUAL_BOOST'
  | 'REPLAN_REASON_AUDIO_ADJUST'
  | 'REPLAN_REASON_REJECT_TIMING_STRATEGY'
  | 'REPLAN_REASON_CODEC_COMPATIBILITY'
  | 'REPLAN_REASON_PLAYBACK_DIAGNOSTIC'
  | 'NO_MEDIA_QUALITY_REPLAN'
  | 'REPLAN_REASON_PROFILE_DOWNGRADE'
  | 'REPLAN_REASON_CONTAINER_ADJUST';

export interface PlanningReason {
  readonly code: PlanningReasonCode;
  readonly description: string;
  readonly context?: Readonly<Record<string, unknown>> | undefined;
}
