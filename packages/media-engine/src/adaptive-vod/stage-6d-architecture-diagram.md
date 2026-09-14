# VME V3.2 Stage 6D Architecture Diagram — BrowserAdaptivePlaybackAdapter

## 1. Concrete Browser Playback Adapter Architecture

```mermaid
graph TD
    subgraph Core ["VME Platform-Neutral Orchestration (V3.2)"]
        App["Application / Client UI"]
        Session["AdaptiveVodSession"]
        StateMachine["AdaptiveVodStateMachine (15 States, Generation Token Authority)"]
        StartupCoord["AdaptiveStartupCoordinator"]
        FeedbackCoord["AdaptiveFeedbackCoordinator"]
        SwitchOrch["AdaptiveSwitchOrchestrator"]
        SeekCoord["AdaptiveSeekCoordinator"]
        RebufferCoord["AdaptiveRebufferCoordinator"]
        DeliveryRuntime["SegmentDeliveryRuntime"]
        Port["AdaptivePlaybackPort (Platform Interface)"]

        App --> Session
        Session --> StateMachine
        Session --> StartupCoord
        Session --> FeedbackCoord
        Session --> SwitchOrch
        Session --> SeekCoord
        Session --> RebufferCoord
        Session --> DeliveryRuntime
        Session --> Port
    end

    subgraph Adapter ["Browser Adaptive Playback Adapter (Stage 6D)"]
        BrowserAdapter["BrowserAdaptivePlaybackAdapter (implements AdaptivePlaybackPort)"]
        Probe["BrowserCapabilityProbe (Stage 6A)"]
        MSManager["MediaSourceManager (Stage 6B)"]
        Appender["SourceBufferAppender (Stage 6B FIFO Append Queue)"]
        Bridge["MediaElementBridge (Stage 6C)"]
        Observer["FramePresentationObserver (Stage 6C rVFC Timing)"]

        Port --> BrowserAdapter
        BrowserAdapter --> Probe
        BrowserAdapter --> MSManager
        BrowserAdapter --> Appender
        BrowserAdapter --> Bridge
        BrowserAdapter --> Observer
    end

    subgraph Browser ["Browser Native Runtime / DOM Primitives"]
        VideoElement["HTMLVideoElement (<video>)"]
        MediaSourceAPI["MediaSource (MSE Engine)"]
        SourceBufferAPI["SourceBuffer (fMP4 Bitstream Queue)"]
        RVFCAPI["requestVideoFrameCallback (Hardware Display Clock)"]

        Probe -. probes .-> MediaSourceAPI
        Probe -. probes .-> RVFCAPI
        MSManager --> MediaSourceAPI
        MSManager --> VideoElement
        Appender --> SourceBufferAPI
        Bridge --> VideoElement
        Observer --> VideoElement
    end

    subgraph DataFlow ["Segment Data & Telemetry Flow"]
        DeliveryRuntime -- "fMP4 Segments" --> Port
        Port -- "appendSegment()" --> Appender
        Appender -- "FIFO updateend sync" --> SourceBufferAPI
        SourceBufferAPI -- "Decoded Frames" --> VideoElement
        Observer -- "Presentation Timestamps & Jitter" --> BrowserAdapter
        Bridge -- "Playhead & Buffered Ranges" --> BrowserAdapter
        BrowserAdapter -- "PlaybackStateSnapshot" --> FeedbackCoord
    end
```

---

## 2. Playback Lifecycle & Initialization Flow

```mermaid
sequenceDiagram
    autonumber
    participant Session as AdaptiveVodSession
    participant Adapter as BrowserAdaptivePlaybackAdapter
    participant MS as MediaSourceManager
    participant Appender as SourceBufferAppender
    participant Bridge as MediaElementBridge
    participant DOM as HTMLVideoElement

    Session->>Adapter: loadSource(initPayload, mimeType)
    Adapter->>MS: initSource()
    MS-->>Adapter: Object URL (blob:...)
    Adapter->>Bridge: setSourceUrl(objectUrl)
    Bridge->>DOM: src = objectUrl
    Adapter->>MS: createSourceBuffer(mimeType)
    MS->>MS: await 'sourceopen'
    MS-->>Adapter: SourceBuffer instance
    Adapter->>Appender: create(SourceBuffer)
    Adapter->>Appender: append(initPayload, 0)
    Appender->>Appender: await 'updateend'
    Appender-->>Adapter: outcome: APPENDED
    Adapter-->>Session: loadSource() resolved

    Session->>Adapter: appendSegment(chunk1, 1)
    Adapter->>Appender: append(chunk1, 1)
    Appender->>Appender: FIFO Queue & updateend
    Appender-->>Adapter: outcome: APPENDED
    Adapter-->>Session: appendSegment() resolved

    Session->>Adapter: play()
    Adapter->>Bridge: play()
    Bridge->>DOM: video.play()
    DOM-->>Bridge: resolved
    Bridge-->>Adapter: resolved
    Adapter-->>Session: play() resolved
```
