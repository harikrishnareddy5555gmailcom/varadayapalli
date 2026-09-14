# VME V3.2 Stage 6 — Browser Playback Platform Boundary Architecture Design

## 1. Executive Summary

Universal Media Engine (VME) V3.2 has established a hardened, framework-independent, pure TypeScript adaptive playback engine with a deterministic 15-state lifecycle, monotonic generation safety, continuous ABR feedback (V2.6), safe representation switching (V2.7), keyframe-aligned seeking (V2.8), stall recovery (Stage 4E), and a unified public facade (`AdaptiveVodSession`).

Stage 6 designs the **Browser Playback Platform Boundary** — the concrete platform adapter bridging VME's platform-neutral `AdaptivePlaybackPort` contract to modern web browser media subsystems (Media Source Extensions / MSE, HTML5 `<video>`, and `requestVideoFrameCallback`).

This document specifies the complete, modular, framework-independent browser adapter architecture without introducing DOM types into VME core, without duplicating playback/state authority, and without timestamp manipulation.

---

## 2. Current Architecture Baseline

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          Application / Consumer                             │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                     VME Public SDK (AdaptiveVodSession)                      │
├─────────────────────────────────────────────────────────────────────────────┤
│  • AdaptiveVodStateMachine (15 states, generation tokens, lifecycle owner)  │
│  • AdaptiveStartupCoordinator (initial rep selection, init segment delivery)│
│  • AdaptiveFeedbackCoordinator (continuous ABR evaluation via V2.6 Engine) │
│  • AdaptiveSwitchOrchestrator (representation switch handover via V2.7)     │
│  • AdaptiveSeekCoordinator (timeline alignment & keyframe seek via V2.8)    │
│  • AdaptiveRebufferCoordinator (stall recovery & emergency downswitching)   │
│  • AdaptiveVodTelemetryCollector (immutable metrics & telemetry snapshot)   │
│  • AdaptiveVodEventEmitter (22 strongly typed domain events)                │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│             AdaptivePlaybackPort (Platform-Neutral Boundary)                │
│    loadSource() | appendSegment() | play() | pause() | seek() | snapshot    │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                   [STAGE 6 IMPLEMENTATION BOUNDARY]
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│               BrowserAdaptivePlaybackAdapter (Stage 6)                      │
│   ┌─────────────────────┬──────────────────────┬─────────────────────────┐  │
│   │ Capability Detector │  HTMLMediaElement    │  MediaSource Extension  │  │
│   │   (MSE, Codecs)     │   Lifecycle Manager  │   SourceBuffer Appender │  │
│   └─────────────────────┴──────────────────────┴─────────────────────────┘  │
│   ┌────────────────────────────────────────────┬─────────────────────────┐  │
│   │   Frame Observer (rVFC / Telemetry Probe)  │  WebCodecs (Future SPI) │  │
│   └────────────────────────────────────────────┴─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Authoritative Responsibilities
- **Lifecycle & Epochs**: `AdaptiveVodStateMachine` owns state and generation tokens exclusively.
- **ABR Selection**: `SelectionEngine` (V2.6) owns representation choices.
- **Switch Verification & Cooldown**: `SwitchingCoordinator` / `SwitchVerifier` (V2.7).
- **Timeline & Keyframes**: `SegmentIndex` (V2.8).
- **Delivery & Cache**: `SegmentDeliveryRuntime` (V3.1).
- **Telemetry**: `AdaptiveVodTelemetryCollector`.
- **Platform Execution**: `AdaptivePlaybackPort` (Stage 6 adapter).

---

## 3. Stage 6 Goals

1. Implement `AdaptivePlaybackPort` for real browser runtimes via a dedicated package adapter `BrowserAdaptivePlaybackAdapter`.
2. Provide browser capability probing (MSE support, container/codec MIME support, seamless switching capabilities, and hardware acceleration hints).
3. Manage `MediaSource` and `SourceBuffer` append queues cleanly with backpressure and `updateend` synchronization.
4. Bridge native HTMLMediaElement playback events (`playing`, `pause`, `waiting`, `stalled`, `ended`, `error`, `seeking`, `seeked`) into `AdaptivePlaybackPort` events without event duplication.
5. Provide high-fidelity buffered range reporting (`getBufferedAhead()`, `bufferedRanges`).
6. Integrate non-intrusive presentation timing metrics via `HTMLVideoElement.requestVideoFrameCallback` when supported.
7. Ensure 100% disposal safety: detach all event listeners, abort pending SourceBuffer appends, revoke Object URLs, and release DOM element references.

---

## 4. Non-Goals

1. **No Core Modification**: Zero changes to V3.2 core coordinators, policies, or state machine.
2. **No Framework Coupling**: Zero React, Vue, Angular, or UI library dependencies.
3. **No Village Specifics**: Zero coupling to `apps/village` social or UI features.
4. **No Timestamp Rewriting**: VME will never shift, forge, or fabricate presentation timestamps (PTS/DTS) in the browser adapter.
5. **No Duplicate State Machine**: The adapter does not maintain an independent playback state machine.
6. **No Duplicate Generation Counter**: The adapter never increments or validates generation tokens independently.
7. **No Manifest Parsing in Adapter**: The adapter receives pre-packaged fMP4 segment payloads from `SegmentDeliveryRuntime`.
8. **No Live Streaming / WebRTC**: V3.2 remains focused strictly on on-demand (VOD) adaptive streaming.

---

## 5. Browser Boundary Architecture

The browser platform adapter lives in `packages/media-engine/src/adapters/browser/adaptive/` (or submodule `playback/`) and implements `AdaptivePlaybackPort`.

```
AdaptiveVodSession
       │
       ▼ (Pure TypeScript Types)
AdaptivePlaybackPort
       │
       ▼ (Browser Environment Boundary)
BrowserAdaptivePlaybackAdapter
  ├── BrowserCapabilityProbe
  ├── MediaSourceManager
  ├── SourceBufferAppender
  ├── MediaElementBridge
  └── FramePresentationObserver (rVFC)
```

The core VME codebase remains 100% pure TypeScript without ambient `window`, `document`, or DOM types. The browser adapter is imported only by browser-targeted applications or browser bundles.

---

## 6. Capability Detection Architecture (`BrowserCapabilityProbe`)

### Probed Capabilities:
1. **MediaSource Support**: `typeof window !== 'undefined' && 'MediaSource' in window`.
2. **Codec / Container MIME Support**:
   - `MediaSource.isTypeSupported('video/mp4; codecs="avc1.64001f, mp4a.40.2"')`
   - `MediaSource.isTypeSupported('video/mp4; codecs="avc1.4d401f"')`
   - `MediaSource.isTypeSupported('video/mp4; codecs="avc1.42e01e"')`
3. **Seamless Switching Support**: Validates `SourceBuffer.changeType` or multiple TrackBuffer capability.
4. **Frame Callback Support**: `'requestVideoFrameCallback' in HTMLVideoElement.prototype`.
5. **WebCodecs Support**: `typeof window !== 'undefined' && 'VideoDecoder' in window`.
6. **Managed Media Source (MMS)**: Detects Safari/iOS ManagedMediaSource if available.

### Fallback Policy:
If MSE is unavailable or codec unsupported, capability detection returns `{ canPlay: false, supportsMse: false }`, allowing `AdaptiveVodSession` to fail gracefully with `NO_CERTIFIED_REPRESENTATIONS` or fallback to direct element source playback if supported.

---

## 7. Playback Adapter Architecture (`BrowserAdaptivePlaybackAdapter`)

### Contract Implementation:
```typescript
export class BrowserAdaptivePlaybackAdapter implements AdaptivePlaybackPort {
  // 1. Source & Buffer Management
  async loadSource(initPayload: Uint8Array, mimeType: string): Promise<void>;
  async appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void>;

  // 2. Playback Control
  async play(): Promise<void>;
  async pause(): Promise<void>;
  async seek(timeSeconds: number): Promise<void>;

  // 3. Inspection & Telemetry
  getCurrentTime(): number;
  getBufferedAhead(): number;
  isPaused(): boolean;
  isEnded(): boolean;
  supportsSeamlessSwitching(): boolean;
  getSnapshot(): PlaybackStateSnapshot;
  getCapabilities(): PlaybackCapabilities;

  // 4. Events & Lifecycle
  setEventListener(listener: (event: string, data?: unknown) => void): void;
  dispose(): Promise<void>;
}
```

---

## 8. HTMLMediaElement Boundary

1. **Element Injection vs Creation**:
   - Host application can pass an existing `HTMLVideoElement` (e.g. from UI).
   - If not provided, adapter creates an internal detached `document.createElement('video')`.
2. **Audio & Autoplay Attributes**:
   - Configurable `muted: boolean` (defaults to `true` for autoplay compliance).
   - `playsInline: boolean` (defaults to `true` for mobile Safari).
3. **Event Subscriptions**:
   - Attached with native `addEventListener`: `playing`, `pause`, `waiting`, `stalled`, `ended`, `error`, `seeking`, `seeked`, `timeupdate`.
   - Cleanly removed with stored cleanup callbacks upon disposal.
4. **Play Promise Handling**:
   - Standard `video.play()` returns a Promise.
   - Handled with `.catch((err) => { ... })` to catch `NotAllowedError` (autoplay policy rejection) or `AbortError` (interrupted play), forwarding as typed platform error.

---

## 9. MediaSource Extensions (MSE) Design

1. **`MediaSource` Instance Lifecycle**:
   - Created during `loadSource()`.
   - Assigned to video element via `URL.createObjectURL(mediaSource)` (or `srcObject` where supported).
   - Awaits `'sourceopen'` event before creating SourceBuffer.
2. **`SourceBuffer` Management**:
   - Created with `mediaSource.addSourceBuffer(mimeType)`.
   - Mode set to `'segments'` for fMP4 ISO BMFF delivery.
3. **Sequential Append Queue**:
   - Media segment appends must be strictly serialized (never append while `sourceBuffer.updating === true`).
   - Maintains an asynchronous FIFO queue:
     ```typescript
     private _appendQueue: Uint8Array[] = [];
     private _isAppending = false;
     ```
   - Each append waits for `sourceBuffer.addEventListener('updateend', ..., { once: true })`.
4. **QuotaExceededError Handling**:
   - If `QuotaExceededError` occurs during append, triggers cleanup of historical buffered ranges behind the playhead (`sourceBuffer.remove(0, currentPlayhead - 10)`), then retries append once.
5. **Abort / Reset during Seek / Switch**:
   - If a seek or representation switch occurs, pending segment appends in the queue are cleared.
   - If `sourceBuffer.updating` is true, wait for completion or call `sourceBuffer.abort()` safely.

---

## 10. WebCodecs Future Boundary

1. **Role of WebCodecs in VME**:
   - WebCodecs (`VideoDecoder`, `AudioDecoder`, `VideoFrame`) provides low-latency decoding and canvas rendering for advanced pipelines (e.g., custom frame effects, frame interpolation, transcoder validation).
2. **Stage 6 Boundary**:
   - In Stage 6, WebCodecs capability is detected via `BrowserCapabilityProbe`.
   - The primary Stage 6 playback engine uses standard HTMLMediaElement + MSE for maximum stability and battery/hardware decoding efficiency.
   - WebCodecs playback will be exposed as an alternative pluggable `WebCodecsAdaptivePlaybackPort` in future stages (V3.3+).

---

## 11. `requestVideoFrameCallback` Design

Modern Chromium and Safari support `HTMLVideoElement.requestVideoFrameCallback(callback)`:
1. **Frame Metrics Collected**:
   - `presentedFrames`: Total presented video frames.
   - `expectedDisplayTime`: Presentation timeline sync.
   - `presentationDelay`: Jitter between decoded PTS and display.
2. **Telemetry Integration**:
   - Provides dropped frame counts and rendering jitter signals to `AdaptiveVodTelemetryCollector` without affecting playback control.
3. **Graceful Fallback**:
   - If `requestVideoFrameCallback` is unavailable, fallback to standard `timeupdate` polling or `video.webkitDroppedFrameCount`.

---

## 12. Browser to VME Event Mapping

| Native Browser Event | Adapter Mapping | Session Translation | Core Action / Coordinator |
|---|---|---|---|
| `playing` | `'playing'` | `session.emit('playing')` | State Machine confirms `PLAYING` |
| `pause` | `'pause'` | `session.emit('paused')` | State Machine confirms `PAUSED` |
| `waiting` / `stalled` | `'waiting'` / `'stalled'` | - | `AdaptiveRebufferCoordinator.handleRebuffer()` |
| `seeking` | `'seeking'` | - | Internal adapter synchronization |
| `seeked` | `'seeked'` | - | `AdaptiveSeekCoordinator` confirms timeline |
| `ended` | `'ended'` | `session.emit('completed')` | State Machine transitions to `COMPLETED` |
| `error` | `'error'` | `session.emit('failed')` | State Machine transitions to `FAILED` |

---

## 13. Platform Error Mapping to VME Typed Errors

| Browser Exception / Error Code | VME Error Code | Category | Action |
|---|---|---|---|
| `NotAllowedError` (Autoplay failed) | `STARTUP_BUFFER_FAILED` | `PLAYBACK` | Emits failure or prompts user gesture |
| `NotSupportedError` (Codec invalid) | `NO_CERTIFIED_REPRESENTATIONS` | `PLAYBACK` | Session rejects representation |
| `MediaError.MEDIA_ERR_DECODE` | `UNRECOVERABLE_REBUFFER` | `PLAYBACK` | Fatal playback error |
| `MediaError.MEDIA_ERR_NETWORK` | `INIT_SEGMENT_DELIVERY_FAILED` | `DELIVERY` | Delivery retry or fail |
| `QuotaExceededError` | `STARTUP_BUFFER_FAILED` | `BUFFER` | Evict back-buffer and retry |
| Stale SourceBuffer append | `RUNTIME_DISPOSED` | `RUNTIME` | Discarded safely |

---

## 14. Generation Safety Integration

- `AdaptiveVodStateMachine` remains the single generation authority.
- When `AdaptiveSeekCoordinator`, `AdaptiveSwitchOrchestrator`, or `AdaptiveRebufferCoordinator` triggers an operation, the session passes operation identifiers down.
- If a browser callback (e.g. `updateend` or `seeked`) fires after a generation increment or after `dispose()`, the adapter checks its internal active token and safely drops the callback without state mutation.

---

## 15. Disposal & Resource Lifecycle

When `session.dispose()` calls `adapter.dispose()`:
1. Clear event listeners from `HTMLVideoElement`.
2. Clear and abort pending `_appendQueue`.
3. Call `sourceBuffer.abort()` if `updating === false`.
4. Remove SourceBuffer from `MediaSource` if open.
5. Revoke Object URL via `URL.revokeObjectURL(this._mediaSourceUrl)`.
6. Set `video.src = ''` and `video.load()`.
7. Cancel active `requestVideoFrameCallback` handle.
8. If the video element was internally created, remove from DOM if attached.
9. Mark `_isDisposed = true` and reject all subsequent operations.

---

## 16. Dependency Graph

```
packages/media-engine/src/
├── adaptive-vod/
│   ├── adaptive-vod-types.ts (Defines AdaptivePlaybackPort)
│   ├── adaptive-vod-session.ts (Consumes AdaptivePlaybackPort)
│   └── ...
└── adapters/browser/adaptive/
    ├── browser-capability-probe.ts (Implements capability detection)
    ├── media-source-manager.ts (MSE lifecycle & SourceBuffer)
    ├── source-buffer-appender.ts (Append queue & backpressure)
    ├── frame-presentation-observer.ts (rVFC metrics)
    └── browser-adaptive-playback.adapter.ts (Implements AdaptivePlaybackPort)
```

---

## 17. Proposed Folder Structure for Stage 6 Implementation

```
packages/media-engine/src/adapters/browser/adaptive/
├── browser-adaptive-playback.adapter.ts
├── browser-capability-probe.ts
├── media-source-manager.ts
├── source-buffer-appender.ts
├── frame-presentation-observer.ts
├── index.ts
└── tests/
    ├── browser-capability-probe.test.ts
    ├── source-buffer-appender.test.ts
    ├── browser-adaptive-playback.adapter.test.ts
    └── browser-playback-integration.test.ts
```

---

## 18. Public API Impact

- **Zero Breaking Changes** to existing public SDK contracts (`AdaptiveVodSession`, `IAdaptiveVodSession`, `AdaptiveVodSessionOptions`).
- `BrowserAdaptivePlaybackAdapter` will be exported from `packages/media-engine/src/index.ts` as the standard browser implementation of `AdaptivePlaybackPort`.
- External consumers can pass `new BrowserAdaptivePlaybackAdapter({ videoElement })` into `AdaptiveVodSessionOptions.playbackAdapter`.

---

## 19. Testing Strategy

1. **Unit Tests (Node.js / Vitest)**:
   - Test capability probe with mocked `window.MediaSource` and `isTypeSupported`.
   - Test `SourceBufferAppender` FIFO queue with mock SourceBuffer (`updating`, `updateend`, `error`).
   - Test `BrowserAdaptivePlaybackAdapter` state translation and disposal idempotency.
2. **Contract Tests**:
   - Verify `BrowserAdaptivePlaybackAdapter` strictly satisfies `AdaptivePlaybackPort`.
3. **Adversarial / Race Tests**:
   - Rapid seek storms during active `updateend` appends.
   - Rapid play/pause during video loading.
   - Disposal while `sourceBuffer.updating === true`.
   - `QuotaExceededError` simulation and back-buffer eviction.
4. **End-to-End Browser Tests (Playwright)**:
   - Playback of real CMAF/fMP4 test vectors in Chromium / WebKit.

---

## 20. Performance Strategy

- **Zero Polling**: Playback state relies on event-driven callbacks (`timeupdate`, `playing`, `pause`) rather than tight polling intervals.
- **Asynchronous Appends**: Segments appended via non-blocking Promise chains.
- **Back-buffer Pruning**: Keeps buffer memory bounded (e.g. max 30s back-buffer, 20s forward-buffer).
- **Lightweight rVFC**: Video frame callback only calculates lightweight timestamp diffs.

---

## 21. Media Integrity Strategy

- **No Timestamp Tampering**: Segments appended with native presentation timestamps without manual offsets.
- **Clean Init Segment Handling**: Initialization segment (`ftyp` + `moov`) appended first before media segments (`moof` + `mdat`).
- **Seamless Keyframe Alignment**: Keyframe alignment verified by `SegmentIndex` before handover.

---

## 22. Browser Compatibility Strategy

- **Chromium / Chrome / Edge**: Full MSE + AVC/AAC + `requestVideoFrameCallback`.
- **Safari / WebKit (macOS / iOS)**: Full MSE / ManagedMediaSource + standard HTMLVideoElement.
- **Firefox / Gecko**: Full MSE + standard HTMLVideoElement.
- **Headless / Node.js**: Returns `canPlay: false` gracefully without throwing reference errors.

---

## 23. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Autoplay rejection (`NotAllowedError`) | Play command fails | Catch rejection, keep state in `READY`/`PAUSED`, and notify consumer |
| SourceBuffer `QuotaExceededError` on long streams | Playback stalls | Implement automated back-buffer eviction of played ranges |
| `SourceBuffer.updating` append collision | InvalidStateError | Strict FIFO queue awaiting `updateend` before next append |
| Zombie event callbacks after disposal | State corruption | Unregister all event listeners and invalidate adapter reference on `dispose()` |

---

## 24. Migration & Integration Strategy

Because `AdaptiveVodSession` already consumes the platform-neutral `AdaptivePlaybackPort`, integration is 100% plug-and-play:

```typescript
import {
  AdaptiveVodSession,
  BrowserAdaptivePlaybackAdapter,
  RepresentationCatalog,
} from '@universal-media-engine/media-engine';

const playbackAdapter = new BrowserAdaptivePlaybackAdapter({
  videoElement: document.getElementById('my-video') as HTMLVideoElement,
});

const session = AdaptiveVodSession.create({
  assetId: 'asset_123',
  catalog,
  segmentIndices,
  playbackAdapter,
});

await session.start();
```

---

## 25. Future Extensibility

1. **WebCodecs Rendering Port**: When custom video processing or WebGPU post-processing is required, a `WebCodecsAdaptivePlaybackPort` can be plugged in without changing `AdaptiveVodSession`.
2. **ManagedMediaSource Port**: Safari battery-optimized background streaming.
3. **React / Vue Player Component SDK**: Lightweight UI wrapper components around `AdaptiveVodSession`.

---

## 26. Acceptance Criteria

Stage 6 design is accepted when:
1. Browser adapter architecture strictly implements `AdaptivePlaybackPort`.
2. No DOM types or browser dependencies are introduced into V3.2 core.
3. MediaSource and SourceBuffer append sequencing is strictly serialized.
4. Capability detection covers MSE, codecs, seamless switching, and rVFC.
5. All native browser events cleanly bridge into session events.
6. Error handling maps browser DOMExceptions to typed `AdaptiveVodError`.
7. Disposal is deterministic and leaks zero event listeners or memory.
8. Implementation plan is phased cleanly into modular sub-stages.

---

## 27. Explicit Implementation Stages for Stage 6

When authorized for implementation, Stage 6 will proceed through the following phased sub-stages:
- **Stage 6A**: Browser Capability Detector (`BrowserCapabilityProbe`) & Contract Tests.
- **Stage 6B**: MediaSource & SourceBuffer Append Queue Manager (`SourceBufferAppender`, `MediaSourceManager`).
- **Stage 6C**: HTMLMediaElement Event Bridge & Frame Observation (`FramePresentationObserver`).
- **Stage 6D**: Concrete `BrowserAdaptivePlaybackAdapter` Composition & Full Runtime Verification.
