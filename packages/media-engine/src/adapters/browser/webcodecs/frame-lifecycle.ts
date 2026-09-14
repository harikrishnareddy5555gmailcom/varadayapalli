/**
 * Universal Media Engine (VME) - VideoFrame Lifecycle Manager
 * Strict ownership, creation, tracking, transfer, and closing helper to prevent WebCodecs memory leaks.
 */

export interface FrameLike {
  close(): void;
  clone?(): FrameLike;
}

export class VideoFrameLifecycleManager {
  private readonly trackedFrames = new Set<FrameLike>();

  track<T extends FrameLike>(frame: T): T {
    this.trackedFrames.add(frame);
    return frame;
  }

  release(frame: FrameLike): void {
    if (this.trackedFrames.has(frame)) {
      this.trackedFrames.delete(frame);
      try {
        frame.close();
      } catch {
        // Safe double-close guard
      }
    }
  }

  untrack(frame: FrameLike): void {
    this.trackedFrames.delete(frame);
  }

  transfer<T extends FrameLike>(frame: T): T {
    // Relinquishes management ownership without closing
    this.trackedFrames.delete(frame);
    return frame;
  }

  closeAll(): void {
    for (const frame of this.trackedFrames) {
      try {
        frame.close();
      } catch {
        // Guard against already closed frames
      }
    }
    this.trackedFrames.clear();
  }

  get activeFrameCount(): number {
    return Math.max(0, this.trackedFrames.size);
  }
}
