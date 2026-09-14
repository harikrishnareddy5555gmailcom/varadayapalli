# VME V3.2 Stage 5 — AdaptiveVodSession Facade & Runtime Integration Implementation Plan

## 1. EXECUTIVE SUMMARY

VME V3.2 has established a complete, modular, verified adaptive VOD engine spanning Stages 1 through 4E:
- **Stage 1**: Core domain contracts, 15-state lifecycle definitions, generation tokens, typed errors, and policy validation.
- **Stage 2**: Deterministic `AdaptiveVodStateMachine`, legal transition matrix, and generation safety.
- **Stage 3**: Platform-neutral `AdaptivePlaybackPort`, `PlaybackCapabilities`, `PlaybackStateSnapshot`, and `AdaptiveVodTelemetryCollector`.
- **Stage 4A**: `AdaptiveStartupCoordinator` (certified representation selection and startup pipeline).
- **Stage 4B**: `AdaptiveFeedbackCoordinator` (continuous throughput/QoS evaluation delegating to V2.6 `SelectionEngine`).
- **Stage 4C**: `AdaptiveSwitchOrchestrator` (safe representation transitions delegating to V2.7 `SwitchingCoordinator`).
- **Stage 4D**: `AdaptiveSeekCoordinator` (timeline alignment and latest-seek-wins delivery prioritization).
- **Stage 4E**: `AdaptiveRebufferCoordinator` (stall detection, prioritized refill, and emergency downswitching).

**Stage 5** introduces `AdaptiveVodSession`, a thin, public, framework-independent session facade that composes these existing coordinators into a cohesive public SDK boundary without duplicating any subsystem logic or violating domain authority.

---

## 2. CURRENT ARCHITECTURE DISCOVERED

Across the repository, the VME subsystem ownership is strictly demarcated:
* **V2.1**: Playback lifecycle, timeline position, pause/play synchronization.
* **V2.2**: Delivery/network intelligence, throughput estimation, buffer policy.
* **V2.3**: Playback Quality of Service (QoS) scoring and classification.
* **V2.4**: Representation catalog, metadata certification, codec compatibility.
* **V2.6**: ABR selection algorithms and bitrate ranking (`SelectionEngine`).
* **V2.7**: Switching safety gates, cooldown enforcement, and transition verification (`SwitchingCoordinator`, `SwitchVerifier`).
* **V2.8**: Segment index, timing metadata, timeline alignment (`SegmentIndex`).
* **V3.0**: Physical fMP4/CMAF byte generation and integrity check.
* **V3.1**: Segment caching, scheduling, fetching, and byte validation (`SegmentDeliveryRuntime`).
* **V3.2 Stage 1–4E**: Platform-neutral orchestration layer coordinating the lifecycle without manipulating media bytes, synthesizing timestamps, or duplicating lower-layer logic.

---

## 3. STAGE 5 GOALS

1. Provide a single, ergonomic entry point (`AdaptiveVodSession`) for initializing, controlling, observing, and terminating an adaptive VOD session.
2. Compose all V3.2 coordinators (`AdaptiveStartupCoordinator`, `AdaptiveFeedbackCoordinator`, `AdaptiveSwitchOrchestrator`, `AdaptiveSeekCoordinator`, `AdaptiveRebufferCoordinator`) through clean dependency injection.
3. Expose a stable public command API (`start()`, `play()`, `pause()`, `seek()`, `requestSwitch()`, `dispose()`).
4. Expose immutable snapshot getters (`getState()`, `getCurrentRepresentation()`, `getTelemetrySnapshot()`, `getPlaybackSnapshot()`).
5. Route platform playback events from `AdaptivePlaybackPort` into the appropriate coordinators.
6. Provide unified event subscriptions via `on()`, `off()`, `once()` backed by `AdaptiveVodEventEmitter`.
7. Enforce monotonic generation safety across all session operations.
8. Enforce deterministic, idempotent disposal ordering.

---

## 4. SCOPE

- Designing and implementing `AdaptiveVodSession` class and its factory `AdaptiveVodSession.create(input)`.
- Defining public session interfaces, snapshot contracts, and command options.
- Establishing port event routing between `AdaptivePlaybackPort` and the session coordinators.
- Integration tests verifying end-to-end orchestration across startup, playback, feedback, switching, seeking, rebuffering, completion, and disposal.
- Public exports in `packages/media-engine/src/adaptive-vod/index.ts` and `packages/media-engine/src/index.ts`.

---

## 5. EXPLICIT NON-GOALS

Stage 5 will NOT implement or modify:
- **No ABR algorithms**: Bitrate calculations and selection logic remain in V2.6 `SelectionEngine`.
- **No switching safety algorithms**: Cooldown, certification gates, and compatibility verification remain in V2.7 `SwitchingCoordinator`.
- **No segment scheduling or caching**: Runtimes remain in V3.1 `SegmentDeliveryRuntime`.
- **No state machine duplication**: `AdaptiveVodStateMachine` remains the sole state authority.
- **No DOM/Browser dependencies**: Core runtime remains strictly platform-agnostic with zero browser globals (`window`, `document`, `HTMLVideoElement`, `MediaSource`).
- **No Village integration**: `apps/village` remains untouched.
- **No timestamp modification**: Zero PTS/DTS rewriting or timestamp synthesis.

---

## 6. EXISTING DEPENDENCY GRAPH

```text
               +-------------------------------------+
               |      AdaptiveVodStateMachine        |
               +-------------------+-----------------+
                                   ^
                                   |
+----------------------------------+-----------------------------------+
|                                  |                                   |
|   +--------------------------+   |   +---------------------------+   |
|   | AdaptiveStartup          |   |   | AdaptiveFeedback          |   |
|   | Coordinator (Stage 4A)   |   |   | Coordinator (Stage 4B)    |   |
|   +------------+-------------+   |   +-------------+-------------+   |
|                |                 |                 |                 |
|                v                 |                 v                 |
|       V2.6 SelectionEngine       |        V2.6 SelectionEngine       |
|       V3.1 SegmentDeliveryRuntime|                                   |
|                                  |                                   |
|   +--------------------------+   |   +---------------------------+   |
|   | AdaptiveSwitch           |   |   | AdaptiveSeek              |   |
|   | Orchestrator (Stage 4C)  |   |   | Coordinator (Stage 4D)    |   |
|   +------------+-------------+   |   +-------------+-------------+   |
|                |                 |                 |                 |
|                v                 |                 v                 |
|       V2.7 SwitchingCoordinator  |        V3.1 SegmentDeliveryRuntime|
|                                  |                                   |
|   +--------------------------+   |                                   |
|   | AdaptiveRebuffer         |   |                                   |
|   | Coordinator (Stage 4E)   |---+                                   |
|   +------------+-------------+                                       |
|                |                                                     |
|                v                                                     |
|       V2.6 / V2.7 / V3.1                                             |
+----------------------------------------------------------------------+
```

---

## 7. PROPOSED SESSION ARCHITECTURE

`AdaptiveVodSession` acts as a facade over the 5 coordinators, state machine, port, and telemetry:

```text
                                  +--------------------+
                                  | Application / User |
                                  +---------+----------+
                                            |
                                            | Public Commands & Events
                                            v
+-------------------------------------------------------------------------------------------+
|                                    AdaptiveVodSession                                     |
|                                                                                           |
|  [ State Machine ]  <------------------------ Controls Transitions & Generation Tokens  |
|  [ Telemetry Collector ]  <------------------ Aggregates Unified Metrics & Snapshots      |
|  [ Event Emitter ]  <------------------------ Emits 22 Strongly Typed Domain Events       |
|                                                                                           |
|  +---------------------+  +---------------------+  +-----------------------------------+  |
|  |  StartupCoordinator |  | FeedbackCoordinator |  | SwitchOrchestrator                |  |
|  +---------------------+  +---------------------+  +-----------------------------------+  |
|  +---------------------+  +---------------------+  +-----------------------------------+  |
|  |  SeekCoordinator    |  | RebufferCoordinator |  | AdaptivePlaybackPort (Platform)   |  |
|  +---------------------+  +---------------------+  +-----------------------------------+  |
+-------------------------------------------------------------------------------------------+
```

---

## 8. `AdaptiveVodSession` PUBLIC API

```typescript
export interface AdaptiveVodSessionOptions extends AdaptiveVodSessionInput {
  readonly selectionEngine?: SelectionEngine | undefined;
  readonly switchingCoordinator?: SwitchingCoordinator | undefined;
  readonly telemetry?: AdaptiveVodTelemetryCollector | undefined;
  readonly events?: AdaptiveVodEventEmitter | undefined;
  readonly autoPlay?: boolean | undefined;
  readonly getThroughputEstimate?: (() => ThroughputSignal | undefined) | undefined;
  readonly getQoSSignal?: (() => QoSSignal | undefined) | undefined;
}

export class AdaptiveVodSession {
  // Factory
  static create(options: AdaptiveVodSessionOptions): AdaptiveVodSession;

  // Identity & Properties
  readonly sessionId: string;
  readonly assetId: MediaAssetId;
  readonly createdAt: string;
  readonly policy: AdaptiveVodPolicy;

  // State & Inspection
  get state(): AdaptiveVodState;
  get generation(): GenerationToken;
  get activeRepresentation(): MediaRepresentation | null;
  get isDisposed(): boolean;
  
  getSnapshot(): AdaptiveVodSessionSnapshot;
  getTelemetrySnapshot(): AdaptiveVodTelemetrySnapshot;
  getPlaybackSnapshot(): PlaybackStateSnapshot;

  // Lifecycle & Playback Commands
  start(input?: Partial<StartupExecutionInput>): Promise<StartupExecutionResult>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(targetTimeSeconds: number): Promise<SeekExecutionResult>;
  requestSwitch(targetRepresentationId: RepresentationId, reason?: string): Promise<SwitchOrchestratorResult>;
  
  // Event Subscription
  on<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): AdaptiveVodEventSubscription;
  off<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;
  once<T extends AdaptiveVodEventType>(type: T, listener: AdaptiveVodEventListener<T>): void;

  // Teardown
  dispose(): Promise<void>;
}
```

---

## 9. INTERNAL SESSION API

Internally, `AdaptiveVodSession` maintains:
- Private references to the 5 coordinators.
- Private port event handler binding port events (`play`, `pause`, `waiting`, `stalled`, `ended`, `error`, `timeupdate`) to coordinator actions and state transitions.
- Internal coordinator wire-up connecting `AdaptiveFeedbackCoordinator.onSwitchRequested` to `AdaptiveSwitchOrchestrator.orchestrateSwitch()`.
- Representation sync notifying `AdaptiveFeedbackCoordinator` and `AdaptiveRebufferCoordinator` whenever the active representation changes.

---

## 10. DEPENDENCY INJECTION DESIGN

All dependencies are injected via `AdaptiveVodSessionOptions`:
- `playbackAdapter`: Concrete `AdaptivePlaybackPort` (mock, MSE, WebCodecs).
- `catalog`: Certified `RepresentationCatalog`.
- `segmentIndices`: Map of `SegmentIndex` for each representation.
- `sourceAdapter`: Underlying `DeliverySourceAdapter`.
- `selectionEngine` / `switchingCoordinator`: Optional domain engines (defaults provided).
- `telemetry` / `events`: Optional monitoring collectors (defaults created per-session).

---

## 11. LIFECYCLE OWNERSHIP

The 15-state lifecycle is owned exclusively by `AdaptiveVodStateMachine`:
- **Startup**: `IDLE` → `INITIALIZING` → `SELECTING_INITIAL` → `LOADING_INIT` → `BUFFERING_STARTUP` → `READY` (and `PLAYING` if `autoPlay` is true). Driven by `AdaptiveStartupCoordinator`.
- **Playback**: `READY` ⇄ `PLAYING` ⇄ `PAUSED`. Driven by session playback commands or port events.
- **ABR Selection**: `PLAYING` → `EVALUATING_SELECTION` → `PLAYING` (or `SWITCHING`). Driven by `AdaptiveFeedbackCoordinator`.
- **Switching**: `PLAYING`/`EVALUATING_SELECTION` → `SWITCHING` → `PLAYING`. Driven by `AdaptiveSwitchOrchestrator`.
- **Seeking**: `PLAYING`/`PAUSED`/`READY` → `SEEKING` → `PLAYING`/`PAUSED`. Driven by `AdaptiveSeekCoordinator`.
- **Rebuffering**: `PLAYING`/`EVALUATING_SELECTION`/`SWITCHING` → `REBUFFERING` → `PLAYING`. Driven by `AdaptiveRebufferCoordinator`.
- **Completion**: `PLAYING` → `COMPLETED`. Triggered on media playback end.
- **Failure**: Any non-terminal state → `FAILED`. Triggered on unrecoverable error.
- **Disposal**: Any state → `DISPOSED`. Triggered on `session.dispose()`.

---

## 12. COMMAND / STATE LEGALITY MATRIX

| Command | IDLE | INITIALIZING..BUFFERING | READY | PLAYING | PAUSED | EVALUATING | SWITCHING | SEEKING | REBUFFERING | COMPLETED | FAILED | DISPOSED |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `start()` | **LEGAL** | REJECT | REJECT | REJECT | REJECT | REJECT | REJECT | REJECT | REJECT | REJECT | REJECT | REJECT |
| `play()` | REJECT | QUEUE/REJECT | **LEGAL** | NO-OP | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | REJECT | REJECT | REJECT |
| `pause()` | REJECT | REJECT | NO-OP | **LEGAL** | NO-OP | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | REJECT | REJECT | REJECT |
| `seek()` | REJECT | REJECT | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | REJECT | REJECT |
| `requestSwitch()` | REJECT | REJECT | REJECT | **LEGAL** | **LEGAL** | **LEGAL** | QUEUE/REJECT | QUEUE/REJECT | REJECT | REJECT | REJECT | REJECT |
| `dispose()` | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | **LEGAL** | NO-OP |

---

## 13. COORDINATOR COMPOSITION & WIRE-UP

1. Session constructs `AdaptiveVodStateMachine`, `AdaptiveVodEventEmitter`, `AdaptiveVodTelemetryCollector`.
2. Session constructs `AdaptiveStartupCoordinator`.
3. On startup completion, session obtains initial `MediaRepresentation` and active `SegmentDeliveryRuntime`.
4. Session constructs and starts `AdaptiveFeedbackCoordinator`, wiring `onSwitchRequested` to trigger `AdaptiveSwitchOrchestrator.orchestrateSwitch()`.
5. Session constructs `AdaptiveSwitchOrchestrator`, `AdaptiveSeekCoordinator`, and `AdaptiveRebufferCoordinator`.
6. When a switch succeeds, session updates active representation across all coordinators.

---

## 14. EVENT ARCHITECTURE

The 22 authoritative events defined in `adaptive-vod-events.ts` are emitted through the session's `AdaptiveVodEventEmitter`:
- Consumers subscribe directly using `session.on('event', listener)`.
- All coordinator-emitted events are naturally broadcast on the shared emitter.
- Session ensures no events leak or duplicate.

---

## 15. TELEMETRY ARCHITECTURE

- All coordinators record operational metrics to `AdaptiveVodTelemetryCollector`.
- `session.getTelemetrySnapshot()` queries the collector directly, returning a frozen `AdaptiveVodTelemetrySnapshot`.
- Zero duplicated metrics calculations in `AdaptiveVodSession`.

---

## 16. ERROR ARCHITECTURE

- All runtime errors are instances of `AdaptiveVodError` with standard codes (`INITIALIZATION_FAILED`, `STARTUP_TIMEOUT`, `REPRESENTATION_NOT_FOUND`, `SWITCH_REJECTED`, `SEEK_OUT_OF_BOUNDS`, `UNRECOVERABLE_REBUFFER`, `RUNTIME_DISPOSED`, etc.).
- Errors are emitted via `failed` event and recorded in telemetry.
- Terminal errors transition state machine to `FAILED`.

---

## 17. GENERATION SAFETY

- Every asynchronous operation (`start`, `seek`, `switch`, `rebuffer`) generates a `GenerationToken` via `stateMachine.beginOperation(type, reason)`.
- Coordinators check `stateMachine.isCurrentGeneration(token)` across async gaps.
- When an operation is superseded (e.g. `seek` during `switch` or `rebuffer`), the older operation detects generation mismatch and exits gracefully with outcome `'STALE'`.

---

## 18. PLAYBACK EVENT INTEGRATION

`AdaptivePlaybackPort.setEventListener()` receives port events:
- `'play'`: Transitions `PAUSED` → `PLAYING` (if valid), updates telemetry.
- `'pause'`: Transitions `PLAYING` → `PAUSED` (if valid), updates telemetry.
- `'waiting'` / `'stalled'`: Triggers `rebufferCoordinator.handleRebuffer({ triggerReason: 'STALL_DETECTED' })`.
- `'ended'`: Transitions `PLAYING` → `COMPLETED`, emits `completed`.
- `'error'`: Handles platform playback failure, transitions to `FAILED`.

---

## 19. BUFFER / REBUFFER INTEGRATION

- `AdaptiveFeedbackCoordinator` samples buffer via `playbackPort.getBufferedAhead()`.
- If buffer drops below `criticalThresholdSeconds`, feedback coordinator evaluates emergency downswitch or emits `buffercritical`.
- On platform stall, `AdaptiveRebufferCoordinator` prioritizes segment fetching, refills buffer to `startupMinBufferSeconds`, and resumes playback.

---

## 20. ABR & SWITCH INTEGRATION

- Continuous feedback evaluations in `AdaptiveFeedbackCoordinator` invoke V2.6 `SelectionEngine.evaluate(selectionContext)`.
- If a switch is recommended, `onSwitchRequested` invokes `AdaptiveSwitchOrchestrator.orchestrateSwitch(request)`.
- Switch orchestrator delegates safety verification to V2.7 `SwitchingCoordinator.executeSwitch()`.
- On successful switch verification, active representation is updated session-wide.

---

## 21. SEEK INTEGRATION

- `session.seek(targetTimeSeconds)` delegates to `AdaptiveSeekCoordinator.seek({ targetTimeSeconds })`.
- Seek coordinator invalidates previous operations with `stateMachine.beginOperation('SEEK')`.
- Prioritizes target segment via `IMMEDIATE` priority and resumes playback intent.

---

## 22. DISPOSAL ORDERING

Deterministic, safe, idempotent teardown sequence:
1. If already disposed, return immediately (no-op).
2. Set internal `_isDisposed = true`.
3. Stop feedback timer and background polling in `AdaptiveFeedbackCoordinator`.
4. Invalidate all pending operations by transitioning state to `DISPOSED` via `stateMachine.transition('DISPOSED', 'Session disposed')`.
5. Cancel in-flight coordinator operations (`seekCoordinator.cancel()`, `rebufferCoordinator.cancel()`, `switchOrchestrator.cancel()`).
6. Dispose `SegmentDeliveryRuntime`.
7. Dispose `AdaptivePlaybackPort`.
8. Emit `disposed` event and record disposal telemetry.
9. Detach all event listeners from `AdaptiveVodEventEmitter`.

---

## 23. PUBLIC EXPORTS

In `packages/media-engine/src/adaptive-vod/index.ts` and `packages/media-engine/src/index.ts`:
- Export `AdaptiveVodSession`.
- Export `AdaptiveVodSessionOptions`, `AdaptiveVodSessionSnapshot`.
- Re-export all coordinator types, error types, event types, and telemetry types.

---

## 24. FRAMEWORK & BROWSER ISOLATION

Zero DOM or browser dependencies in core. All platform-specific interactions are abstracted behind `AdaptivePlaybackPort` and `DeliverySourceAdapter`.

---

## 25. FUTURE COMPATIBILITY

- Accommodates live streaming, WebRTC, MSE, and WebCodecs adapters via the clean port interfaces.
- Decoupled from manifest parsing format.

---

## 26. TEST ARCHITECTURE & PLAN

Stage 5 verification will include comprehensive test suites in `packages/media-engine/src/adaptive-vod/tests/vme-v32-session-facade.test.ts`:
1. **Construction & Factory**: Validates input validation, default engine instantiation, and initial `IDLE` state.
2. **Startup Integration**: Verifies `start()` initiates playback, chooses optimal representation, loads init segments, and enters `PLAYING`.
3. **Playback Commands**: Tests `play()`, `pause()`, `seek()` legality and state machine transitions.
4. **ABR Feedback & Switching Integration**: Verifies periodic feedback evaluations trigger automatic seamless or safe-restart representation switches.
5. **Rebuffer Recovery Integration**: Tests port stall triggers `AdaptiveRebufferCoordinator` and recovers playback.
6. **Concurrent Operations & Race Conditions**: Tests `seek()` interrupting `switch()`, `seek()` during `rebuffer()`, and `dispose()` during `startup()`.
7. **Error Handling & Terminal State**: Tests unrecoverable delivery errors transition session to `FAILED` with typed `AdaptiveVodError`.
8. **Disposal Invariants**: Verifies idempotent disposal, timer cancellation, and rejection of commands after disposal.

---

## 27. PERFORMANCE, SCALABILITY & BACKWARD COMPATIBILITY

- **Performance**: Zero polling loops outside configured feedback intervals; lightweight event dispatch.
- **Scalability**: Zero global singletons; each session is fully encapsulated and isolated.
- **Backward Compatibility**: Fully preserves existing V1, V2, V3.0, and V3.1 public APIs.

---

## 28. RISKS & MITIGATIONS

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Race between automatic switch and user seek | State machine or delivery mismatch | Seek calls `stateMachine.beginOperation('SEEK')`, invalidating the switch generation token |
| Rapid repeat rebuffer triggers | Multiple concurrent recovery loops | `AdaptiveRebufferCoordinator` coalesces concurrent triggers into a single active promise |
| Memory leaks on undisposed sessions | Timer or listener retention | Deterministic `dispose()` lifecycle detaches listeners and clears intervals |

---

## 29. ARCHITECTURAL ISSUES REQUIRING DECISION

*No blocking architectural conflicts found.*
- `AdaptiveVodSession` contract in `adaptive-vod-types.ts` defines an interface with session properties (`sessionId`, `assetId`, `createdAt`, `state`, `generation`, `currentRepresentation`, `policy`).
- The concrete class `AdaptiveVodSession` will implement this interface while adding control methods (`start`, `play`, `pause`, `seek`, `requestSwitch`, `dispose`, `on`, `getSnapshot`, `getTelemetrySnapshot`, etc.).

---

## 30. IMPLEMENTATION STAGES (STAGE 5 BREAKDOWN)

- **Stage 5A**: Session domain contracts & options (`adaptive-vod-types.ts`).
- **Stage 5B**: Session class skeleton, factory, and dependency injection (`adaptive-vod-session.ts`).
- **Stage 5C**: Startup coordinator integration and initial playback initialization.
- **Stage 5D**: Playback control commands (`play`, `pause`, `seek`) and playback port event forwarding.
- **Stage 5E**: Feedback & switch coordinator integration (`AdaptiveFeedbackCoordinator` → `AdaptiveSwitchOrchestrator`).
- **Stage 5F**: Rebuffer coordinator integration (`AdaptivePlaybackPort` stall events → `AdaptiveRebufferCoordinator`).
- **Stage 5G**: Telemetry, events, and snapshot aggregation.
- **Stage 5H**: Idempotent disposal, race safety, and error handling.
- **Stage 5I**: Full integration test suite and public index re-exports.

---

## 31. ACCEPTANCE CRITERIA FOR STAGE 5

- `AdaptiveVodSession` implements clean facade pattern with zero duplicated ABR, switching, delivery, or timeline logic.
- 100% of lifecycle transitions pass through `AdaptiveVodStateMachine`.
- All operations adhere to monotonic `GenerationToken` checks.
- All unit, integration, and adversarial tests pass with 0 regressions.
- `pnpm typecheck`, `pnpm build`, and `git diff --check` pass with zero errors.
- Village application remains completely untouched.

---

## 32. STOP CONDITION

Design phase complete. Awaiting user review and approval before implementing Stage 5.
