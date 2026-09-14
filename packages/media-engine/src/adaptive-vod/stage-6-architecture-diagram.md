# VME V3.2 Stage 6 — Browser Playback Platform Boundary Architecture Diagram

```mermaid
flowchart TD
    subgraph AppLayer["Host Application / Consumer Layer"]
        App["Web Application / Player UI"]
    end

    subgraph CoreSDK["VME V3.2 Core SDK Facade"]
        Session["AdaptiveVodSession (Composition Root)"]
    end

    subgraph CoreSubsystems["Authoritative Core Subsystems (Platform-Independent)"]
        SM["AdaptiveVodStateMachine\n(15 States & Monotonic Generation)"]
        StartupCoord["AdaptiveStartupCoordinator\n(Certified Representation Startup)"]
        FeedbackCoord["AdaptiveFeedbackCoordinator\n(Continuous ABR Loop)"]
        SelectionEng["V2.6 SelectionEngine\n(ABR Scoring & Candidate Ranking)"]
        SwitchOrch["AdaptiveSwitchOrchestrator\n(Representation Handover)"]
        SwitchCoord["V2.7 SwitchingCoordinator\n(Switch Safety & Verification)"]
        SeekCoord["AdaptiveSeekCoordinator\n(Timeline Alignment)"]
        SegIndex["V2.8 SegmentIndex\n(Keyframe & Segment Mapping)"]
        RebufferCoord["AdaptiveRebufferCoordinator\n(Stall Recovery & Downswitch)"]
        DeliveryRuntime["V3.1 SegmentDeliveryRuntime\n(fMP4 Fetch, Priority Queue & Cache)"]
        Telemetry["AdaptiveVodTelemetryCollector\n(Bounded Metrics & Snapshots)"]
        Events["AdaptiveVodEventEmitter\n(22 Typed Domain Events)"]
    end

    subgraph PlatformBoundary["Platform Boundary (Interface)"]
        Port["AdaptivePlaybackPort\n(loadSource, appendSegment, play, pause, seek, snapshot)"]
    end

    subgraph BrowserAdapter["Stage 6: Browser Adaptive Playback Adapter"]
        AdapterFacade["BrowserAdaptivePlaybackAdapter\n(Implements AdaptivePlaybackPort)"]
        CapProbe["BrowserCapabilityProbe\n(MSE, Codecs, rVFC, Hardware Hints)"]
        MSMgr["MediaSourceManager\n(MediaSource & Object URL Lifecycle)"]
        SBAppender["SourceBufferAppender\n(Sequential Append Queue & Backpressure)"]
        ElBridge["MediaElementBridge\n(HTMLVideoElement Controls & Event Bridge)"]
        FrameObs["FramePresentationObserver\n(requestVideoFrameCallback & Jitter Probe)"]
    end

    subgraph BrowserAPIs["Native Browser Platform Subsystems"]
        HTMLVideo["HTMLVideoElement (<video>)"]
        MSE["MediaSource & SourceBuffer APIs"]
        DOMEvents["DOM Media Events\n(playing, pause, waiting, stalled, ended, error)"]
        rVFC["HTMLVideoElement.requestVideoFrameCallback"]
        WebCodecs["WebCodecs API (Future Extensibility)"]
    end

    %% Application to Session
    App -->|start, play, pause, seek, switch| Session
    Session -->|Typed Events & Snapshots| App

    %% Session to Core Subsystems
    Session --> SM
    Session --> StartupCoord
    Session --> FeedbackCoord
    Session --> SwitchOrch
    Session --> SeekCoord
    Session --> RebufferCoord
    Session --> Telemetry
    Session --> Events

    %% Subsystems internal wiring
    StartupCoord --> DeliveryRuntime
    StartupCoord --> SelectionEng
    FeedbackCoord --> SelectionEng
    SwitchOrch --> SwitchCoord
    SeekCoord --> SegIndex
    SeekCoord --> DeliveryRuntime
    RebufferCoord --> SwitchOrch
    RebufferCoord --> DeliveryRuntime

    %% Session & Coordinators to Port
    Session -->|Playback Commands| Port
    StartupCoord -->|loadSource & Init Segment| Port
    DeliveryRuntime -.->|fMP4 Media Segments| Port
    SeekCoord -->|seek playhead| Port
    RebufferCoord -->|Query Buffering| Port

    %% Port to Browser Adapter
    Port <|..- AdapterFacade

    %% Browser Adapter Internal Wiring
    AdapterFacade --> CapProbe
    AdapterFacade --> MSMgr
    AdapterFacade --> SBAppender
    AdapterFacade --> ElBridge
    AdapterFacade --> FrameObs

    %% Adapter to Browser APIs
    MSMgr --> MSE
    SBAppender --> MSE
    ElBridge --> HTMLVideo
    ElBridge --> DOMEvents
    FrameObs --> rVFC
    CapProbe -.-> WebCodecs

    %% Event Feedback Loop (Browser -> Port -> Session -> Core)
    DOMEvents -->|Native Event Bridge| ElBridge
    ElBridge -->|Port Event: stalled/waiting| Port
    Port -->|Rebuffer Trigger| RebufferCoord
    ElBridge -->|Port Event: ended| Port
    Port -->|State: COMPLETED| SM
    ElBridge -->|Port Event: playing/paused| Port
    Port -->|State Sync| Session
    FrameObs -->|Rendering Diagnostics| Telemetry
```
