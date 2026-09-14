# VME V3.2 Stage 6C Walkthrough — HTMLMediaElement Playback Bridge & Frame Presentation Observation

## 1. Objective

Stage 6C establishes the browser-specific HTML media element playback control and event translation boundary, alongside dedicated `requestVideoFrameCallback` presentation timing and dropped-frame observation for the upcoming `BrowserAdaptivePlaybackAdapter`.

It encapsulates native media element operations (`play()`, `pause()`, `seek()`, `setSourceUrl()`, `getBufferedRanges()`, `getSnapshot()`), error normalization, typed DOM event bridging (`MediaBridgeEvent`), and read-only frame presentation metrics with zero DOM type leakage into core VME contracts.

---

## 2. Architecture

```
AdaptivePlaybackPort (Platform Boundary)
               │
               ▼
   [Stage 6C Subsystem]
   ┌─────────────────────────────────────────────────────────────┐
   │                    MediaElementBridge                       │
   │  • Encapsulates HTMLMediaElement controls (play, pause, seek)│
   │  • Extracts and validates buffered ranges                   │
   │  • Produces immutable PlaybackStateSnapshot                 │
   │  • Bridges DOM events (play, pause, waiting, stalled, error)│
   │  • Normalizes browser MediaErrors honestly                  │
   └──────────────────────────────┬──────────────────────────────┘
                                  │
                                  ▼
   ┌─────────────────────────────────────────────────────────────┐
   │                FramePresentationObserver                    │
   │  • requestVideoFrameCallback (rVFC) observation             │
   │  • Recursive scheduling with zero setInterval polling       │
   │  • Measures mediaTime, expectedDisplayTime, presentedFrames │
   │  • Captures webkitDroppedFrameCount if exposed              │
   │  • Gracefully falls back when rVFC is unsupported           │
   └─────────────────────────────────────────────────────────────┘
```

---

## 3. Files Created

1. **`packages/media-engine/src/adapters/browser/adaptive/media-element-types.ts`**:
   - `MediaBridgeEventType` (`play`, `playing`, `pause`, `waiting`, `stalled`, `seeking`, `seeked`, `ended`, `error`, `timeupdate`, `durationchange`, `progress`).
   - `NormalizedMediaError`, `MediaBridgeEvent`, `TimeRangesLike`, `VideoFrameCallbackMetadataLike`, `HTMLMediaElementLike`.
   - `FramePresentationSnapshot`, `IMediaElementBridge`, `IFramePresentationObserver`.

2. **`packages/media-engine/src/adapters/browser/adaptive/media-element-bridge.ts`**:
   - `MediaElementBridge` implementing `IMediaElementBridge`.
   - Non-swallowed `play()` promise rejections mapped to `AdaptiveVodError`.
   - Validated `seek(timeSeconds)` execution.
   - Pure conversion of `TimeRanges` into `PlaybackBufferedRange[]` using Stage 3 validator.
   - DOM event translation and `MediaError` code normalization.

3. **`packages/media-engine/src/adapters/browser/adaptive/frame-presentation-observer.ts`**:
   - `FramePresentationObserver` implementing `IFramePresentationObserver`.
   - Recursive scheduling via `requestVideoFrameCallback`.
   - Read-only presentation timing and dropped-frame metrics.
   - Clean cancellation via `cancelVideoFrameCallback` upon disposal.

4. **`packages/media-engine/src/adapters/browser/adaptive/tests/media-element-bridge.test.ts`**:
   - 10 unit tests covering play, play rejection, pause, seek, invalid seek coordinates, buffered range extraction, source URL assignment, DOM event bridging, MediaError normalization, and disposal idempotency.

5. **`packages/media-engine/src/adapters/browser/adaptive/tests/frame-presentation-observer.test.ts`**:
   - 6 unit tests covering rVFC support detection, metadata capture, recursive rescheduling, duplicate loop prevention, cancellation, unsupported fallback mode, and post-disposal safety.

---

## 4. Files Modified

1. **`packages/media-engine/src/adapters/browser/adaptive/index.ts`**:
   - Re-exported Stage 6C types and classes.

2. **`packages/media-engine/src/index.ts`**:
   - Exported `MediaElementBridge`, `FramePresentationObserver`, and related public types.

---

## 5. HTMLMediaElement Boundary

- All DOM interfaces (`HTMLMediaElement`, `HTMLVideoElement`, `TimeRanges`, `MediaError`) are isolated to `packages/media-engine/src/adapters/browser/adaptive/`.
- No DOM types leak into core VME contracts (`AdaptivePlaybackPort` and `AdaptiveVodSession` remain pure platform-neutral TypeScript).
- Mockable injectable interfaces (`HTMLMediaElementLike`, `TimeRangesLike`) allow 100% deterministic unit testing in headless Node.js.

---

## 6. Playback Commands

- `play()`: calls `element.play()`, propagates rejections as typed `AdaptiveVodError`, never swallows errors.
- `pause()`: calls `element.pause()`, synchronizes state.
- `seek(timeSeconds)`: verifies non-negative finite coordinate before assigning `element.currentTime`.
- `setSourceUrl(url)`: sets `element.src` and triggers `load()` on detachment.

---

## 7. Playback Snapshot

- Produces immutable `PlaybackStateSnapshot` using real media element values (`currentTimeSeconds`, `durationSeconds`, `paused`, `ended`, `bufferedRanges`, `playbackRate`).
- Values reflect browser authority without competing state machines.

---

## 8. Buffered Range Conversion

- Converts browser `TimeRanges` into `readonly PlaybackBufferedRange[]`.
- Validates finite, non-negative coordinates (`end >= start`) using `validatePlaybackBufferedRange`.
- Computes `getBufferedAhead()` relative to current playback position.

---

## 9. Browser Event Bridge

- Translates native browser media events into strongly typed `MediaBridgeEvent`.
- Event listeners are registered with proper cleanup references.

---

## 10. Error Mapping

- Maps `MediaError` codes (1: `MEDIA_ERR_ABORTED`, 2: `MEDIA_ERR_NETWORK`, 3: `MEDIA_ERR_DECODE`, 4: `MEDIA_ERR_SRC_NOT_SUPPORTED`) into structured `NormalizedMediaError`.

---

## 11. FramePresentationObserver

- Observes frame presentation timing via `requestVideoFrameCallback`.
- Captures `mediaTime`, `expectedDisplayTime`, `presentedFrames`, `processingDurationMs`.
- Operates in read-only mode (zero frame modification, zero canvas rendering).

---

## 12. requestVideoFrameCallback Behavior

- Uses clean recursive scheduling on each frame callback.
- Prevents duplicate loops if `start()` is invoked repeatedly.
- Cancels active callback handle via `cancelVideoFrameCallback` on `stop()` or `dispose()`.

---

## 13. Dropped-Frame Observation

- Reads `element.webkitDroppedFrameCount` when exposed by the browser.
- Reports `null` if hardware dropped-frame counters are unavailable (zero fabrication).

---

## 14. Disposal / Listener Cleanup

- Detaches all event listeners from the media element.
- Cancels active video frame callbacks.
- Rejects post-disposal commands deterministically with `RUNTIME_DISPOSED`.
- Fully idempotent.

---

## 15. Capability Integration

- Uses `BrowserCapabilityProbe` (from Stage 6A) to determine feature availability.
- Falls back safely when `requestVideoFrameCallback` is absent.

---

## 16. Tests

- `media-element-bridge.test.ts`: 10/10 PASS.
- `frame-presentation-observer.test.ts`: 6/6 PASS.
- `media-source-manager.test.ts`: 6/6 PASS.
- `source-buffer-appender.test.ts`: 7/7 PASS.
- `browser-capability-probe.test.ts`: 8/8 PASS.
- Total Stage 6 browser adapter tests: **37/37 PASS**.
- All Adaptive VOD core tests: **156/156 PASS**.

---

## 17. Verification Results

```text
pnpm typecheck                                                 PASS (0 errors)
pnpm test packages/media-engine/src/adapters/browser/adaptive/ PASS (5 test files, 37/37 tests)
pnpm test packages/media-engine/src/adaptive-vod/tests/        PASS (12 test files, 156/156 tests)
pnpm build                                                     PASS (ESM & DTS built cleanly in 18s)
git diff --check                                               PASS (Clean)
git diff -- apps/village                                       PASS (Untouched)
```

---

## 18. Village Isolation

`apps/village` is **100% UNTOUCHED**.

---

## 19. Architectural Deviations

**NONE**.

---

## 20. Remaining Stage 6 Work

The following remain intentionally unimplemented:
- **Stage 6D**: Concrete `BrowserAdaptivePlaybackAdapter` Composition & Full Runtime Verification.
- Integration of MSE, MediaElementBridge, and FramePresentationObserver into a complete `AdaptivePlaybackPort` implementation.
