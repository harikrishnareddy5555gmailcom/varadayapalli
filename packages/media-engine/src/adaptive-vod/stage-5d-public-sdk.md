# VME V3.2 — Adaptive VOD Public SDK Documentation

## 1. Overview & Package Entrypoint

The Universal Media Engine (VME) V3.2 Adaptive VOD module provides a framework-independent, production-grade media delivery and adaptive playback orchestration SDK.

Consumers import all public symbols from the root package entrypoint:

```typescript
import {
  AdaptiveVodSession,
  type IAdaptiveVodSession,
  type AdaptiveVodSessionOptions,
  type AdaptiveVodSessionSnapshot,
  type AdaptivePlaybackPort,
  type PlaybackStateSnapshot,
  type SessionStartupResult,
  type SessionSeekResult,
  type SessionSwitchResult,
  type SessionCommandOutcome,
  AdaptiveVodError,
  type AdaptiveVodErrorCode,
} from '@universal-media-engine/media-engine';
```

---

## 2. Public Session Facade (`AdaptiveVodSession`)

`AdaptiveVodSession` is the single public facade and composition root. Applications create a session instance using the static factory:

```typescript
const session = AdaptiveVodSession.create(options);
```

### Key Interface Methods:
- **`start(options?)`**: Validates prerequisites, selects initial representation (via V2.6 SelectionEngine), loads initial segment, buffers startup data, and reaches `READY` or `PLAYING`.
- **`play()`**: Resumes playback through the playback port and updates state to `PLAYING`.
- **`pause()`**: Pauses playback through the playback port and updates state to `PAUSED`.
- **`seek(targetTimeSeconds, options?)`**: Aligns timeline to keyframes (via V2.8 SegmentIndex), fetches required segment, aligns playback port, and restores playback state.
- **`requestSwitch(targetRepresentationId, options?)`**: Performs safe representation switch (via V2.7 SwitchingCoordinator).
- **`getSnapshot()`**: Returns an immutable snapshot of session state, playhead, buffer, active representation, and generation epoch.
- **`getTelemetrySnapshot()`**: Returns immutable session telemetry and QoS statistics.
- **`getPlaybackSnapshot()`**: Returns immutable platform playback port metrics.
- **`on(event, listener)` / `off(event, listener)` / `once(event, listener)`**: Strongly typed event subscription.
- **`dispose()`**: Idempotent teardown releasing all resources and stopping background timers.

---

## 3. Playback Port Requirement (`AdaptivePlaybackPort`)

VME core is 100% platform-neutral and contains zero DOM or browser dependencies. The host application provides a playback adapter implementing `AdaptivePlaybackPort`:

```typescript
export interface AdaptivePlaybackPort {
  loadSource(initPayload: Uint8Array, mimeType: string): Promise<void>;
  appendSegment(mediaPayload: Uint8Array, sequenceNumber: number): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(timeSeconds: number): Promise<void>;
  getSnapshot?(): unknown;
  getCapabilities?(): unknown;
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

## 4. Lifecycle & Command Outcomes

All major operations return typed command results with unambiguous outcome indicators:

```typescript
export type SessionCommandOutcome =
  | 'COMPLETED'
  | 'NO_OP'
  | 'REJECTED'
  | 'STALE'
  | 'CANCELLED'
  | 'FAILED';
```

---

## 5. Strongly Typed Error Handling

All runtime exceptions thrown by VME are instances of `AdaptiveVodError` with strongly typed error codes:

```typescript
try {
  await session.play();
} catch (err) {
  if (err instanceof AdaptiveVodError) {
    console.error(`VME Error [${err.code}]:`, err.message);
  }
}
```

Supported error codes:
- `INITIALIZATION_FAILED`
- `NO_CERTIFIED_REPRESENTATIONS`
- `WAITING_FOR_EVIDENCE`
- `NO_SAFE_REPRESENTATION`
- `INIT_SEGMENT_DELIVERY_FAILED`
- `STARTUP_BUFFER_FAILED`
- `SWITCH_EXECUTION_FAILED`
- `SEEK_EXECUTION_FAILED`
- `UNRECOVERABLE_REBUFFER`
- `RUNTIME_DISPOSED`
- `INVALID_STATE_TRANSITION`

---

## 6. Dependency Ownership Model

- **Internally Owned**: Coordinators (`AdaptiveStartupCoordinator`, `AdaptiveFeedbackCoordinator`, `AdaptiveSwitchOrchestrator`, `AdaptiveSeekCoordinator`, `AdaptiveRebufferCoordinator`), delivery runtime, and internal event emitters are managed and disposed by `AdaptiveVodSession`.
- **Externally Owned**: Instances injected by options (such as custom `telemetry`, custom `events`, custom `selectionEngine`, custom `switchingCoordinator`) are preserved and not destroyed upon session disposal.

---

## 7. Generation Safety

Monotonic generation tokens ensure that stale background evaluations, network responses, and cancelled switch/seek/rebuffer operations are safely discarded without state corruption. External consumers do not need to manage generation tokens manually.

---

## 8. Example Consumer Integration Flow

```typescript
import {
  AdaptiveVodSession,
  RepresentationCatalog,
  SegmentIndex,
} from '@universal-media-engine/media-engine';

// 1. Initialize catalog and segment indices
const catalog = new RepresentationCatalog();
catalog.register(rep1080p);
catalog.register(rep720p);

// 2. Instantiate session with custom playback port
const session = AdaptiveVodSession.create({
  assetId: 'asset_123',
  catalog,
  segmentIndices: segmentIndicesMap,
  playbackAdapter: myCustomPlaybackPort,
  sourceAdapter: myCdnSourceAdapter,
  autoPlay: true,
});

// 3. Subscribe to events
session.on('playing', (evt) => {
  console.log('Playing at position:', evt.playheadSeconds);
});
session.on('switchcompleted', (evt) => {
  console.log('Switched to:', evt.toRepresentationId);
});

// 4. Start playback
const result = await session.start();
if (result.outcome === 'COMPLETED') {
  console.log('Playback started successfully.');
}

// 5. Cleanup
await session.dispose();
```
