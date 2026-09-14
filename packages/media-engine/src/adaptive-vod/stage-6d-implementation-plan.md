# VME V3.2 Stage 6D Implementation Plan — BrowserAdaptivePlaybackAdapter

## 1. Objective

Stage 6D defines the architecture, design, and implementation plan for `BrowserAdaptivePlaybackAdapter`, the concrete browser implementation of `AdaptivePlaybackPort`.

The adapter composes the browser-specific foundations built across Stages 6A, 6B, and 6C:
- **Stage 6A**: `BrowserCapabilityProbe` (API probing, capability matrix, codec support)
- **Stage 6B**: `MediaSourceManager` & `SourceBufferAppender` (MSE lifecycle, FIFO append queuing, `updateend` synchronization)
- **Stage 6C**: `MediaElementBridge` & `FramePresentationObserver` (HTMLMediaElement controls, DOM event translation, rVFC presentation timing)

Stage 6D provides the complete, production-grade browser playback platform adapter bridging platform-neutral V3.2 orchestration (`AdaptiveVodSession`) with real browser DOM and media pipelines.

---

## 2. Current Architecture

```
Application / UI Layer
          │
          ▼
   AdaptiveVodSession (Facade)
          │
          ├── AdaptiveVodStateMachine (Authoritative Lifecycle & Generation Token)
          ├── AdaptiveStartupCoordinator (Startup Orchestration)
          ├── AdaptiveFeedbackCoordinator (ABR Telemetry & Metrics)
          ├── AdaptiveSwitchOrchestrator (Seamless Track Switching)
          ├── AdaptiveSeekCoordinator (Seek Invalidation & Range Verification)
          ├── AdaptiveRebufferCoordinator (Stall Recovery & Fast Resume)
          └── SegmentDeliveryRuntime (fMP4 Fetch & Delivery Pipeline)
          │
          ▼
   AdaptivePlaybackPort (Platform-Neutral Interface)
          │
          ▼
   [Stage 6D] BrowserAdaptivePlaybackAdapter
          ├── BrowserCapabilityProbe (Stage 6A)
          ├── MediaSourceManager (Stage 6B)
          ├── SourceBufferAppender (Stage 6B)
          ├── MediaElementBridge (Stage 6C)
          └── FramePresentationObserver (Stage 6C)
          │
          ▼
   HTMLVideoElement / MediaSource / WebCodecs (Browser Platform)
```

---

## 3. Existing Contracts

The adapter implements the canonical `AdaptivePlaybackPort` contract defined in `adaptive-vod-types.ts`:

```typescript
export interface AdaptivePlaybackPort {
  loadSource(initPayload: Uint8Array, mimeType: string): Promise<void>;
  appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(timeSeconds: number): Promise<void>;
  getSnapshot?(): PlaybackStateSnapshot;
  getCapabilities?(): PlaybackCapabilities;
  getCurrentTime(): number;
  getBufferedAhead(): number;
  isPaused(): boolean;
  isEnded(): boolean;
  supportsSeamlessSwitching(): boolean;
  setEventListener(listener: (event: string, data?: unknown) => void): void;
  dispose(): Promise<void>;
}
```

---

## 4. Adapter Responsibility

### What the Adapter Owns:
- Composition of browser subsystems (`Probe`, `MediaSourceManager`, `Appender`, `Bridge`, `Observer`).
- Translating `AdaptivePlaybackPort` calls into concrete browser workflows.
- Managing the initialization segment handover to `MediaSource` / `SourceBuffer`.
- Binding the `MediaSource` object URL to the `HTMLVideoElement`.
- Forwarding normalized playback events to the `AdaptiveVodSession` event listener.
- Idempotent teardown and resource deallocation.

### What the Adapter Delegates:
- Capability probing -> `BrowserCapabilityProbe`.
- MSE state & object URL lifecycle -> `MediaSourceManager`.
- Sequential chunk append & quota handling -> `SourceBufferAppender`.
- Media element controls & DOM event bridging -> `MediaElementBridge`.
- Presentation timestamp & drop frame observation -> `FramePresentationObserver`.

### What the Adapter Observes (Read-Only):
- Media element `currentTime`, `duration`, `paused`, `ended`, `bufferedRanges`.
- `requestVideoFrameCallback` presentation metadata and dropped frames.

### What the Adapter Does NOT Own:
- ABR algorithms or representation selection.
- Generation counter authority (owned exclusively by `AdaptiveVodStateMachine`).
- Segment fetching or delivery retry policy.
- Arbitrary buffer eviction heuristics (no hardcoded 30s/60s pruning).
- Timestamp modification or media byte transcoding.

---

## 5. Composition Model

`BrowserAdaptivePlaybackAdapter` is constructed via Dependency Injection, accepting optional configurations and element instances:

```typescript
export interface BrowserAdaptivePlaybackAdapterOptions {
  readonly element?: HTMLMediaElementLike | undefined;
  readonly context?: BrowserPlatformContext & MsePlatformContext | undefined;
  readonly probe?: IBrowserCapabilityProbe | undefined;
  readonly autoCreateElement?: boolean | undefined;
}
```

---

## 6. Port-to-Browser Mapping

| AdaptivePlaybackPort Method | Subsystem Delegation | Primary Implementation |
|---|---|---|
| `loadSource(initPayload, mimeType)` | `MediaSourceManager` + `SourceBufferAppender` + `MediaElementBridge` | Initializes MediaSource, binds Object URL to `<video>`, creates SourceBuffer, appends initialization segment |
| `appendSegment(mediaPayload, seq)` | `SourceBufferAppender` | Appends media segment through strictly sequential FIFO queue |
| `play()` | `MediaElementBridge` | Invokes `<video>.play()`, maps rejections to `AdaptiveVodError` |
| `pause()` | `MediaElementBridge` | Invokes `<video>.pause()` |
| `seek(timeSeconds)` | `MediaElementBridge` | Sets `<video>.currentTime` after coordinate validation |
| `getCurrentTime()` | `MediaElementBridge` | Reads `<video>.currentTime` |
| `getBufferedAhead()` | `MediaElementBridge` | Computes buffer depth relative to current playhead |
| `isPaused()` | `MediaElementBridge` | Reads `<video>.paused` |
| `isEnded()` | `MediaElementBridge` | Reads `<video>.ended` |
| `getSnapshot()` | `MediaElementBridge` + `FramePresentationObserver` | Returns immutable `PlaybackStateSnapshot` with presentation stats |
| `getCapabilities()` | `BrowserCapabilityProbe` | Returns immutable `PlaybackCapabilities` snapshot |
| `supportsSeamlessSwitching()` | `BrowserCapabilityProbe` | Returns boolean probe result |
| `setEventListener(listener)` | `MediaElementBridge` | Translates `MediaBridgeEvent` into port event string |
| `dispose()` | All Subsystems | Drains queues, stops observation, revokes URLs, detaches listeners |

---

## 7. Capability Flow

1. **Construction / Initialization**:
   - `BrowserCapabilityProbe` probes browser globals (`MediaSource`, `WebCodecs`, `rVFC`, `HTMLVideoElement`).
   - Generates an immutable `BrowserCapabilitySnapshot`.
2. **Capability Query**:
   - `getCapabilities()` translates `BrowserCapabilitySnapshot` into `PlaybackCapabilities`.
3. **MIME Validation**:
   - When `loadSource(initPayload, mimeType)` is called, `probe.checkMediaSupport({ mimeType })` is checked.
   - If `UNSUPPORTED`, throws `AdaptiveVodError` (`CODEC_UNSUPPORTED`).

---

## 8. Media Element Ownership

- **External Element Injection**: Caller provides `<video>` element (e.g. from DOM or React ref).
- **Auto-Creation Fallback**: If no element is provided and `autoCreateElement: true`, creates `document.createElement('video')`.
- **Ownership Boundary**:
  - Adapter controls `<video>.src`, `<video>.currentTime`, `<video>.playbackRate`.
  - On `dispose()`: clears `src = ''`, detaches all event listeners, stops frame observer, but does NOT destroy the DOM node if externally supplied.

---

## 9. MSE Flow

```
loadSource(initPayload, mimeType)
       │
       ▼
MediaSourceManager.initSource()  --> Creates MediaSource + Object URL (blob:...)
       │
       ▼
MediaElementBridge.setSourceUrl(url)  --> Sets video.src = url
       │
       ▼
MediaSourceManager.createSourceBuffer(mimeType)  --> Awaits 'sourceopen', adds SourceBuffer
       │
       ▼
SourceBufferAppender.create(sourceBuffer)  --> Initializes FIFO queue
       │
       ▼
SourceBufferAppender.append(initPayload, 0)  --> Appends fMP4 init segment (ftyp/moov)
```

---

## 10. Segment Append Flow

```
appendSegment(mediaPayload, sequenceNumber)
       │
       ▼
Check Adapter Disposal State
       │
       ▼
SourceBufferAppender.append(mediaPayload, sequenceNumber)
       │
       ├── FIFO Queue Task Enqueued
       ├── Await 'updateend'
       └── Return Result: APPENDED / QUOTA_EXCEEDED / APPEND_FAILED
```

---

## 11. Playback Flow

- `play()`: Awaits `MediaElementBridge.play()`. If rejected by autoplay policies (`NotAllowedError`), throws normalized `AdaptiveVodError`.
- `pause()`: Invokes `MediaElementBridge.pause()`.
- `seek(timeSeconds)`: Invokes `MediaElementBridge.seek(timeSeconds)`. Validates finite, non-negative coordinates.
- `getSnapshot()`: Fetches current playhead, duration, paused, ended, and buffered ranges from `MediaElementBridge`.

---

## 12. Event Flow

```
HTMLVideoElement Event (play / pause / waiting / stalled / error / timeupdate / progress)
       │
       ▼
MediaElementBridge.handleDomEvent()
       │
       ▼
MediaBridgeEvent Emitted
       │
       ▼
BrowserAdaptivePlaybackAdapter.onMediaBridgeEvent()
       │
       ▼
AdaptivePlaybackPort Event Listener (event: string, data?: unknown)
       │
       ▼
AdaptiveVodSession / Coordinators (Telemetric & Lifecycle Processing)
```

---

## 13. Error Flow

- **Autoplay Rejection**: `<video>.play()` throws -> `MediaElementBridge` maps -> `AdaptiveVodError` (`INITIALIZATION_FAILED`).
- **Media Element Hardware Failure**: `MEDIA_ERR_DECODE` (3) / `MEDIA_ERR_NETWORK` (2) -> `MediaBridgeEvent` ('error') -> Forwarded to port listener.
- **Quota Exhaustion**: `QuotaExceededError` -> `SourceBufferAppender` returns `QUOTA_EXCEEDED` -> Session rebuffer/switch coordinators handle eviction via explicit `remove(start, end)` policy.
- **Disposal Violations**: Operations on disposed adapter throw `AdaptiveVodError` (`RUNTIME_DISPOSED`).

---

## 14. Frame Observation Flow

```
HTMLVideoElement
       │
       ▼
FramePresentationObserver.start()
       │
       ▼
requestVideoFrameCallback Loop (Recursive)
       │
       ▼
Capture mediaTime, expectedDisplayTime, presentedFrames, droppedFrames
       │
       ▼
Included in getSnapshot() telemetry
```

---

## 15. Buffer Model

- Reads `TimeRanges` from `HTMLMediaElement.buffered`.
- Converts each range to `PlaybackBufferedRange` (`{ startSeconds, endSeconds }`).
- Validates coordinates with `validatePlaybackBufferedRange()`.
- Computes `getBufferedAhead()` = `Math.max(0, currentRange.endSeconds - currentTime)`.

---

## 16. Representation Relationship

- Representation switching is orchestrated above the adapter by `AdaptiveSwitchOrchestrator`.
- When switching representations, `AdaptiveSwitchOrchestrator` delivers new initialization segments and media segments via `loadSource()` or `appendSegment()`.
- Adapter treats all payloads as opaque media data without modifying bytes or timestamps.

---

## 17. Generation Safety

- Zero competing generation counters inside the adapter.
- The authoritative generation token belongs to `AdaptiveVodStateMachine`.
- Adapter uses internal `_isDisposed` flag to cancel stale promises and reject post-disposal commands.

---

## 18. Concurrency

- **Concurrent Appends**: Strictly serialized via `SourceBufferAppender` FIFO queue.
- **Seek During Append**: In-flight append completes; queue can be pruned via `cancelQueuedAppends()`.
- **Disposal During Append**: In-flight queue tasks are drained with `DISPOSED` outcome.

---

## 19. Resource Ownership

| Resource | Created By | Managed By | Disposed By |
|---|---|---|---|
| `HTMLVideoElement` | Caller or Adapter | `MediaElementBridge` | Detached & src cleared by Adapter |
| `MediaSource` | `MediaSourceManager` | `MediaSourceManager` | Closed & dereferenced by `MediaSourceManager` |
| `Object URL` | `MediaSourceManager` | `MediaSourceManager` | Revoked by `MediaSourceManager.dispose()` |
| `SourceBuffer` | `MediaSource` | `SourceBufferAppender` | Aborted & dereferenced on disposal |
| `Append Queue` | `SourceBufferAppender` | `SourceBufferAppender` | Drained & settled on disposal |
| `DOM Listeners` | `MediaElementBridge` | `MediaElementBridge` | Removed by `MediaElementBridge.dispose()` |
| `rVFC Callback` | `FramePresentationObserver` | `FramePresentationObserver` | Cancelled by `FramePresentationObserver.dispose()` |

---

## 20. Disposal

```
BrowserAdaptivePlaybackAdapter.dispose()
       │
       ├── 1. FramePresentationObserver.dispose() (Cancels rVFC loop)
       ├── 2. SourceBufferAppender.dispose() (Drains FIFO queue, aborts SourceBuffer)
       ├── 3. MediaElementBridge.dispose() (Detaches all DOM listeners, clears callbacks)
       ├── 4. MediaSourceManager.dispose() (Revokes Object URL, cleans MediaSource)
       └── 5. Set _isDisposed = true (Idempotent completion)
```

---

## 21. Fallback Strategy

1. **Modern MSE + rVFC (Full Feature)**: Full adaptive streaming with precise frame metrics.
2. **MSE without rVFC**: Full adaptive streaming; frame metrics report fallback snapshot.
3. **Native Direct Playback Only (e.g. iOS Safari Direct Element)**: Direct element playback fallback.
4. **Unsupported Environment (e.g. Node / Headless without injection)**: Gracefully rejects with `CODEC_UNSUPPORTED` or `INITIALIZATION_FAILED`.

---

## 22. Public API

Exported from `packages/media-engine/src/adapters/browser/adaptive/index.ts` and `packages/media-engine/src/index.ts`:

- `BrowserAdaptivePlaybackAdapter` class
- `BrowserAdaptivePlaybackAdapterOptions` interface
- Re-exported Stage 6A, 6B, 6C public types

---

## 23. Folder Structure

```
packages/media-engine/src/adapters/browser/adaptive/
├── browser-capability-types.ts      (Stage 6A)
├── browser-capability-probe.ts      (Stage 6A)
├── source-buffer-types.ts           (Stage 6B)
├── source-buffer-appender.ts        (Stage 6B)
├── media-source-manager.ts          (Stage 6B)
├── media-element-types.ts           (Stage 6C)
├── media-element-bridge.ts          (Stage 6C)
├── frame-presentation-observer.ts   (Stage 6C)
├── browser-adaptive-playback-adapter.ts (Stage 6D)
├── index.ts                         (Submodule Barrel)
└── tests/
    ├── browser-capability-probe.test.ts
    ├── source-buffer-appender.test.ts
    ├── media-source-manager.test.ts
    ├── media-element-bridge.test.ts
    ├── frame-presentation-observer.test.ts
    └── browser-adaptive-playback-adapter.test.ts
```

---

## 24. Test Architecture

The Stage 6D test suite will verify:
1. Adapter instantiation and dependency injection.
2. Capability discovery and `getCapabilities()` mapping.
3. `loadSource()` initialization sequence (MediaSource -> Object URL -> SourceBuffer -> Init Segment).
4. `appendSegment()` sequential chunk delivery.
5. Playback controls (`play()`, `pause()`, `seek()`, `getCurrentTime()`, `getBufferedAhead()`).
6. State snapshot and telemetry generation.
7. DOM event bridging and error mapping.
8. `QuotaExceededError` handling.
9. Idempotent disposal and listener teardown.

---

## 25. Integration Tests

- Comprehensive mock integration test connecting:
  `SegmentDeliveryRuntime` -> `BrowserAdaptivePlaybackAdapter` -> `MediaSource` -> `HTMLVideoElement`.
- Validates real segment delivery into the mock browser pipeline.

---

## 26. Performance

- Zero busy loops or polling intervals.
- Zero copy buffer slice operations where possible.
- Pure event-driven coordination via `updateend` and `requestVideoFrameCallback`.

---

## 27. Observability

- Presentation metrics (presented frames, dropped frames, display jitter) exposed via `getSnapshot()`.
- Telemetry collector consumes standard snapshot without requiring DOM dependencies.

---

## 28. Risks

- Autoplay restrictions in real browsers -> Handled via explicit `AdaptiveVodError` mapping.
- SourceBuffer memory exhaustion -> Surfaced honestly via `QUOTA_EXCEEDED` outcome.

---

## 29. Non-Goals

- Stage 6D will NOT implement WebCodecs software rendering.
- Stage 6D will NOT implement custom Canvas blitting.
- Stage 6D will NOT implement HLS/DASH manifest parsing.
- Stage 6D will NOT modify Village (`apps/village`).

---

## 30. Implementation Phases

1. **Phase 1**: Define `BrowserAdaptivePlaybackAdapterOptions` in `packages/media-engine/src/adapters/browser/adaptive/browser-adaptive-playback-adapter.ts`.
2. **Phase 2**: Implement `BrowserAdaptivePlaybackAdapter` class adhering to `AdaptivePlaybackPort`.
3. **Phase 3**: Export adapter in `index.ts`.
4. **Phase 4**: Create comprehensive test suite `browser-adaptive-playback-adapter.test.ts`.
5. **Phase 5**: Full repository verification (`typecheck`, `test`, `build`, `diff`).

---

## 31. Acceptance Criteria

1. Adapter fully implements `AdaptivePlaybackPort`.
2. Zero DOM types leak into core VME contracts.
3. All Stage 6A, 6B, 6C components are composed cleanly without duplication.
4. All unit and integration tests pass.
5. `apps/village` remains 100% untouched.

---

## 32. STOP Condition

After this design document is reviewed and approved, implementation of Stage 6D will begin upon explicit authorization.
