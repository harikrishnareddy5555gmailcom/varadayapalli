/**
 * Universal Media Engine (VME) - Platform-Neutral Frame Model
 * Encapsulates frame metadata, state machine lifecycle, reference counting, and typed opaque handles.
 */

import { FrameLifecycleError } from './frame-errors.js';
import type { VmeFrameHandle } from './frame-handles.js';

export type VmePixelFormat =
  | 'RGBA'
  | 'BGRA'
  | 'I420'
  | 'I420A'
  | 'I422'
  | 'I444'
  | 'NV12'
  | 'NATIVE_SURFACE';

export type VmeFrameState =
  | 'CREATED'
  | 'OWNED'
  | 'IN_PROCESS'
  | 'TRANSFERRED'
  | 'RELEASED';

export interface VmeColorSpaceMetadata {
  readonly primaries?: string | undefined;
  readonly transfer?: string | undefined;
  readonly matrix?: string | undefined;
  readonly fullRange?: boolean | undefined;
}

export interface VmeFrameInit {
  readonly id: string;
  readonly timestampUs: number;
  readonly durationUs?: number | undefined;
  readonly codedWidth: number;
  readonly codedHeight: number;
  readonly displayWidth?: number | undefined;
  readonly displayHeight?: number | undefined;
  readonly format?: VmePixelFormat | undefined;
  readonly colorSpace?: VmeColorSpaceMetadata | undefined;
  readonly rotationDegrees?: (0 | 90 | 180 | 270) | undefined;
  readonly handle: VmeFrameHandle;
  readonly estimatedSizeBytes?: number | undefined;
  readonly onClose?: (() => void) | undefined;
}

export class VmeFrame {
  readonly id: string;
  readonly timestampUs: number;
  readonly durationUs: number | undefined;
  readonly codedWidth: number;
  readonly codedHeight: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly format: VmePixelFormat;
  readonly colorSpace: VmeColorSpaceMetadata | undefined;
  readonly rotationDegrees: 0 | 90 | 180 | 270;
  readonly estimatedSizeBytes: number;

  private readonly _handle: VmeFrameHandle;
  private readonly _onClose?: (() => void) | undefined;
  private _state: VmeFrameState = 'CREATED';
  private _refCount = 1;

  constructor(init: VmeFrameInit) {
    this.id = init.id;
    this.timestampUs = init.timestampUs;
    this.durationUs = init.durationUs;
    this.codedWidth = init.codedWidth;
    this.codedHeight = init.codedHeight;
    this.displayWidth = init.displayWidth ?? init.codedWidth;
    this.displayHeight = init.displayHeight ?? init.codedHeight;
    this.format = init.format ?? 'RGBA';
    this.colorSpace = init.colorSpace;
    this.rotationDegrees = init.rotationDegrees ?? 0;
    this.estimatedSizeBytes = init.estimatedSizeBytes ?? (this.codedWidth * this.codedHeight * 4);
    this._handle = init.handle;
    this._onClose = init.onClose;
    this._state = 'OWNED';
  }

  get state(): VmeFrameState {
    return this._state;
  }

  get refCount(): number {
    return this._refCount;
  }

  isReleased(): boolean {
    return this._state === 'RELEASED';
  }

  private assertNotReleased(operation: string): void {
    if (this._state === 'RELEASED') {
      throw new FrameLifecycleError(
        `Cannot perform '${operation}' on frame '${this.id}': frame has already been released (use-after-release)`,
        'ERR_FRAME_USE_AFTER_RELEASE',
      );
    }
  }

  getHandle(): VmeFrameHandle {
    this.assertNotReleased('getHandle');
    return this._handle;
  }

  setState(newState: VmeFrameState): void {
    this.assertNotReleased(`transition to ${newState}`);
    if (newState === 'RELEASED') {
      this.release();
      return;
    }
    this._state = newState;
  }

  retain(): this {
    this.assertNotReleased('retain');
    this._refCount += 1;
    return this;
  }

  release(): void {
    if (this._state === 'RELEASED') {
      throw new FrameLifecycleError(
        `Frame '${this.id}' has already been released (double-release detected)`,
        'ERR_FRAME_DOUBLE_RELEASE',
      );
    }

    this._refCount -= 1;
    if (this._refCount <= 0) {
      this._state = 'RELEASED';
      if (this._onClose) {
        try {
          this._onClose();
        } catch {
          // Swallow close errors to guarantee state is released
        }
      }
    }
  }
}
