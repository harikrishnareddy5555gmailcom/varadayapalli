# VME V3.2 Stage 5 — Architecture & Dependency Diagrams

## 1. COMPOSITION & DELEGATION HIERARCHY

```text
+---------------------------------------------------------------------------------------------------+
|                                        AdaptiveVodSession                                         |
|                                                                                                   |
|  Public API:                                                                                      |
|  - start()                     - play()                        - pause()                          |
|  - seek(time)                  - requestSwitch(repId)          - dispose()                        |
|  - getSnapshot()               - getTelemetrySnapshot()        - on(event, fn)                    |
+-------------------------------------------------+-------------------------------------------------+
                                                  |
                         +------------------------+------------------------+
                         |                                                 |
                         v                                                 v
        +---------------------------------+               +----------------------------------+
        |     AdaptiveVodStateMachine     |               |  AdaptiveVodTelemetryCollector   |
        |  - 15-State Deterministic Model |               |  - Bounded Event History         |
        |  - Monotonic Generation Tokens  |               |  - Unified Metric Aggregation    |
        |  - Legal Transition Matrix      |               |  - Immutable Telemetry Snapshots |
        +---------------------------------+               +----------------------------------+
                         |
        +----------------+----------------+--------------------------------+
        |                                 |                                |
        v                                 v                                v
+-----------------------+     +-----------------------+     +-------------------------------+
| AdaptiveStartup       |     | AdaptiveFeedback      |     | AdaptiveSwitch                |
| Coordinator (Stage 4A)|     | Coordinator (Stage 4B)|     | Orchestrator (Stage 4C)       |
|                       |     |                       |     |                               |
| Delegates to:         |     | Delegates to:         |     | Delegates to:                 |
| - V2.6 SelectionEngine|     | - V2.6 SelectionEngine|     | - V2.7 SwitchingCoordinator   |
| - V3.1 DeliveryRuntime|     |                       |     | - V2.7 SwitchVerifier         |
+-----------------------+     +-----------+-----------+     +---------------+---------------+
                                          |                                 |
                                          +--- onSwitchRequested ---------->+
                                                                            |
        +---------------------------------+---------------------------------+
        |                                 |
        v                                 v
+-------------------------------+     +-------------------------------+
| AdaptiveSeek                  |     | AdaptiveRebuffer              |
| Coordinator (Stage 4D)        |     | Coordinator (Stage 4E)        |
|                               |     |                               |
| Delegates to:                 |     | Delegates to:                 |
| - V3.1 SegmentDeliveryRuntime |     | - V2.6 SelectionEngine        |
| - Timeline Alignment          |     | - V2.7 SwitchingCoordinator   |
| - Latest-Seek-Wins Inval.     |     | - V3.1 SegmentDeliveryRuntime |
+-------------------------------+     +-------------------------------+
        |                                             |
        +----------------------+----------------------+
                               |
                               v
              +----------------------------------+
              |       AdaptivePlaybackPort       |
              | (Platform/MSE/WebCodecs Adapter) |
              +----------------------------------+
```

---

## 2. SESSION LIFECYCLE & STATE TRANSITION FLOW

```text
               +--------------+
               |     IDLE     |
               +-------+------+
                       | start()
                       v
               +--------------+
               | INITIALIZING |
               +-------+------+
                       |
                       v
            +--------------------+
            | SELECTING_INITIAL  |
            +----------+---------+
                       |
                       v
               +----------------+
               |  LOADING_INIT  |
               +-------+--------+
                       |
                       v
            +--------------------+
            | BUFFERING_STARTUP  |
            +----------+---------+
                       |
                       +-------------------+
                       |                   |
                       v (autoPlay: false) v (autoPlay: true)
                +--------------+   +---------------+
                |    READY     |   |    PLAYING    |<======================+
                +-------+------+   +---+---+---+---+                       |
                        |              |   ^   ^                           |
                        | play()       |   |   |                           |
                        +--------------+   |   |                           |
                                           |   |                           |
                        +------------------+   |                           |
                        | pause()              | resume()                  |
                        v                      |                           |
                +--------------+               |                           |
                |    PAUSED    |---------------+                           |
                +--------------+                                           |
                                                                           |
         +-----------------------------------------------------------------+
         |                           |                             |
         v (eval timer)              v (seek())                    v (stall)
+----------------------+   +-------------------+         +-------------------+
| EVALUATING_SELECTION |   |      SEEKING      |         |    REBUFFERING    |
+----------+-----------+   +---------+---------+         +---------+---------+
           |                         |                             |
           v (switch needed)         | playback ready              | buffer refilled
+----------------------+             |                             |
|      SWITCHING       |             +---------------------------->+
+----------+-----------+
           |
           v switch verified
      (to PLAYING)
```

---

## 3. ASYNCHRONOUS GENERATION SAFETY FLOW

```text
Time  Operation         StateMachine Generation   Coordinator Action
----  ----------------  -----------------------   -------------------------------------------------
t0    start()           Token(epoch: 1, 'START')  AdaptiveStartupCoordinator starts loading
t1    user seek(30s)    Token(epoch: 2, 'SEEK')   AdaptiveSeekCoordinator invalidates epoch 1
t2    startup completes Token(epoch: 1)           Startup checks isCurrentGeneration(1) -> FALSE (STALE)
                                                  Discards startup payload with 0 state mutation
t3    seek completes    Token(epoch: 2)           Seek checks isCurrentGeneration(2) -> TRUE (COMMITS)
                                                  Playback starts at 30s in PLAYING state
```

---

## 4. ERROR & TERMINATION FLOW

```text
Any Non-Terminal State
         |
         +--- Unrecoverable Delivery/Port Failure ---> State: FAILED
         |                                             Event: failed
         |                                             Telemetry: recordError()
         |
         +--- Media Reaches End ---------------------> State: COMPLETED
         |                                             Event: completed
         |                                             Telemetry: recordCompleted()
         |
         +--- session.dispose() ---------------------> State: DISPOSED
                                                       Event: disposed
                                                       Teardown: Timers, Listeners, Runtimes
```
