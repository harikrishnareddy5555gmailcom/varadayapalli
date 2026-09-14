# VME V3.2 Stage 6A Walkthrough — Browser Capability Detection Foundation

## 1. Objective

Stage 6A implements the browser capability detection boundary for the upcoming `BrowserAdaptivePlaybackAdapter`. It establishes strongly typed, non-throwing, pure TypeScript probing contracts covering `MediaSource` (MSE), `ManagedMediaSource`, `WebCodecs` (`VideoDecoder`, `AudioDecoder`), `HTMLMediaElement` (`<video>`), `requestVideoFrameCallback` (rVFC), Fullscreen, and Picture-in-Picture capabilities.

---

## 2. Files Created

1. **`packages/media-engine/src/adapters/browser/adaptive/browser-capability-types.ts`**:
   - `MediaSupportLevel` (`'PROBABLY' | 'MAYBE' | 'UNSUPPORTED'`).
   - `PlaybackDeliveryMode` (`'MSE' | 'NATIVE_ELEMENT' | 'NONE'`).
   - `MediaSupportQuery` (MIME, codecs, dimensions, framerate, bitrate).
   - `MediaSupportResult` (supported, level, playbackMode, duration).
   - `BrowserCapabilitySnapshot` (immutable boolean matrix of browser APIs).
   - `BrowserPlatformContext` (injectable platform abstraction for testability).
   - `IBrowserCapabilityProbe` interface.

2. **`packages/media-engine/src/adapters/browser/adaptive/browser-capability-probe.ts`**:
   - `BrowserCapabilityProbe` class implementing `IBrowserCapabilityProbe`.
   - Dependency-injected platform resolution.
   - Non-throwing capability checks with fallback logic.
   - Immutable snapshot caching (`Object.freeze`).

3. **`packages/media-engine/src/adapters/browser/adaptive/index.ts`**:
   - Submodule exports for adaptive browser adapters.

4. **`packages/media-engine/src/adapters/browser/adaptive/tests/browser-capability-probe.test.ts`**:
   - 8 comprehensive unit tests covering headless Node.js, modern browser environments, missing MSE, missing WebCodecs, missing rVFC, unsupported codecs, malformed queries, and snapshot immutability.

---

## 3. Files Modified

1. **`packages/media-engine/src/index.ts`**:
   - Exported `BrowserCapabilityProbe` and associated public capability types.

---

## 4. Files Intentionally Not Modified

- All V3.2 core files (`adaptive-vod-session.ts`, `adaptive-playback-port.ts`, `adaptive-vod-state-machine.ts`, etc.) remain 100% untouched.
- `apps/village` remains 100% untouched.
- No HTMLMediaElement playback lifecycle or MSE SourceBuffer queues were created in this stage.

---

## 5. Capability Architecture

```
AdaptiveVodSession / Application
             │
             ▼
    IBrowserCapabilityProbe
             │
   ┌─────────┴─────────┐
   │                   │
   ▼                   ▼
BrowserCapabilityProbe  Mock Capability Probe (Tests)
   │
   ├── MediaSource.isTypeSupported (MSE Mode)
   ├── HTMLMediaElement.canPlayType (Native Mode)
   ├── VideoDecoder / AudioDecoder (WebCodecs)
   └── requestVideoFrameCallback (rVFC)
```

---

## 6. Browser / Core Boundary

- VME core contracts remain completely platform-independent and contain zero DOM/browser global imports.
- `BrowserCapabilityProbe` receives an optional `BrowserPlatformContext`, allowing fully deterministic execution in both browser and non-browser environments.

---

## 7. API Changes

- Added `BrowserCapabilityProbe` and capability types to root package exports.
- Zero breaking changes to existing `AdaptiveVodSession` or `AdaptivePlaybackPort`.

---

## 8. Test Coverage

- 8 new unit tests in `browser-capability-probe.test.ts`.
- 156 existing Adaptive VOD unit and integration tests passing.
- Total test count across adaptive suite: **164/164 tests passing**.

---

## 9. Verification Results

```text
pnpm typecheck                                      PASS (0 errors)
pnpm test browser-capability-probe.test.ts          PASS (8/8 tests)
pnpm test packages/media-engine/src/adaptive-vod/   PASS (12/12 test files, 156/156 tests)
pnpm build                                          PASS (ESM & DTS built cleanly)
git diff --check                                    PASS (Clean)
git diff -- apps/village                            PASS (Untouched)
```

---

## 10. Village Isolation

`apps/village` is **100% UNTOUCHED**.

---

## 11. Future Stage 6 Boundaries

The following remain intentionally unimplemented in Stage 6A and will be addressed in subsequent stages:
- **Stage 6B**: MediaSource & SourceBuffer Append Queue Manager (`SourceBufferAppender`, `MediaSourceManager`).
- **Stage 6C**: HTMLMediaElement Event Bridge & Frame Observation (`FramePresentationObserver`).
- **Stage 6D**: Concrete `BrowserAdaptivePlaybackAdapter` Composition & Full Runtime Verification.

---

## 12. Risks Discovered

None. Browser capability probing operates safely without throwing exceptions on unsupported APIs.

---

## 13. Architectural Deviations

**NONE**. Stage 6A strictly adheres to the approved Stage 6 architecture.
