# VME V3.2 Stage 6B Walkthrough — MSE / SourceBuffer Append Infrastructure

## 1. Objective

Stage 6B establishes the deterministic, browser-specific MediaSource Extensions (MSE) and SourceBuffer append infrastructure for the upcoming `BrowserAdaptivePlaybackAdapter`.

It delivers strictly serialized FIFO append queuing driven by asynchronous `updateend` events, non-throwing MediaSource lifecycle coordination (`CLOSED`, `OPEN`, `ENDED`, `DISPOSED`), typed error classification, deterministic cancellation, mechanical range removal, and clean resource disposal.

---

## 2. Architecture

```
AdaptivePlaybackPort (Platform Boundary)
               │
               ▼
   [Stage 6B Infrastructure]
   ┌─────────────────────────────────────────────────────────────┐
   │                    MediaSourceManager                       │
   │  • Manages MediaSource (CLOSED -> OPEN -> ENDED -> DISPOSED)│
   │  • Creates and revokes Object URLs                          │
   │  • Synchronizes sourceopen before addSourceBuffer()         │
   │  • Manages endOfStream() signaling                          │
   └──────────────────────────────┬──────────────────────────────┘
                                  │
                                  ▼
   ┌─────────────────────────────────────────────────────────────┐
   │                   SourceBufferAppender                      │
   │  • Strict FIFO append queue (zero parallel appends)         │
   │  • updateend & error event coordination                     │
   │  • Non-throwing QuotaExceededError & DOMException handling   │
   │  • Deterministic queue cancellation                         │
   │  • Mechanical remove(start, end) buffer removal             │
   └─────────────────────────────────────────────────────────────┘
```

---

## 3. Files Created

1. **`packages/media-engine/src/adapters/browser/adaptive/source-buffer-types.ts`**:
   - `SourceBufferAppendOutcome` (`APPENDED`, `QUEUED`, `CANCELLED`, `DISPOSED`, `SOURCE_NOT_OPEN`, `SOURCE_BUFFER_UPDATING`, `QUOTA_EXCEEDED`, `APPEND_FAILED`, `INVALID_MIME`, `SOURCE_BUFFER_UNAVAILABLE`).
   - `SourceBufferAppendResult`, `SourceBufferRemoveResult`, `MediaSourceSnapshot`.
   - `SourceBufferLike`, `MediaSourceLike`, `MsePlatformContext`.
   - `ISourceBufferAppender`, `IMediaSourceManager` interfaces.

2. **`packages/media-engine/src/adapters/browser/adaptive/source-buffer-appender.ts`**:
   - `SourceBufferAppender` class implementing `ISourceBufferAppender`.
   - Strictly serialized FIFO queue guaranteeing `appendBuffer()` is never called while `sourceBuffer.updating === true`.
   - Promise settlement on `updateend` / `error`.
   - Deterministic queue draining on `cancelQueuedAppends()` and `dispose()`.

3. **`packages/media-engine/src/adapters/browser/adaptive/media-source-manager.ts`**:
   - `MediaSourceManager` class implementing `IMediaSourceManager`.
   - Lifecycle management (`CLOSED`, `OPEN`, `ENDED`, `DISPOSED`).
   - Object URL creation and revocation.
   - Synchronizes `sourceopen` event before `addSourceBuffer()` execution.

4. **`packages/media-engine/src/adapters/browser/adaptive/tests/source-buffer-appender.test.ts`**:
   - 7 unit tests covering single append, FIFO sequencing, QuotaExceededError, error events, cancellation, mechanical removal, and disposal.

5. **`packages/media-engine/src/adapters/browser/adaptive/tests/media-source-manager.test.ts`**:
   - 6 unit tests covering initialization, object URLs, `sourceopen` synchronization, `endOfStream()`, missing APIs, and disposal idempotency.

---

## 4. Files Modified

1. **`packages/media-engine/src/adapters/browser/adaptive/index.ts`**:
   - Re-exported Stage 6B types and classes.

2. **`packages/media-engine/src/index.ts`**:
   - Exported `SourceBufferAppender`, `MediaSourceManager`, and related public types.

---

## 5. MediaSource Lifecycle

- `MediaSource` instances transition deterministically from `CLOSED` -> `OPEN` (upon `sourceopen`) -> `ENDED` (upon `endOfStream()`) -> `DISPOSED`.
- `createSourceBuffer()` automatically awaits the asynchronous `sourceopen` event if the MediaSource is in a `closed` state, preventing `InvalidStateError`.
- Revokes object URLs upon disposal.

---

## 6. SourceBuffer Append Queue

- Enforces strictly sequential appends.
- Never calls `appendBuffer()` while `sourceBuffer.updating === true`.
- Each append awaits `updateend` before unblocking the next queued operation.
- No media bytes or timestamps are modified (opaque media delivery).

---

## 7. Error Handling

- Catches both synchronous and asynchronous errors.
- Classifies `QuotaExceededError` as outcome `QUOTA_EXCEEDED`.
- Reports DOMExceptions and error events as `APPEND_FAILED`.

---

## 8. QuotaExceededError Behavior

- Surfaces `QUOTA_EXCEEDED` honestly without embedding arbitrary eviction heuristics.
- Does not hardcode fixed 30-second or 60-second buffer deletion rules.

---

## 9. Buffer Removal Boundary

- Exposes purely mechanical `remove(startSeconds, endSeconds)`.
- Does not calculate or decide removal ranges internally.

---

## 10. Cancellation

- `cancelQueuedAppends(reason?)` drains and resolves all waiting unstarted tasks with `CANCELLED`.
- Running in-flight browser appends are allowed to complete or abort safely.

---

## 11. Disposal

- Idempotent and non-throwing.
- Settles all pending queue entries with `DISPOSED` or `CANCELLED`.
- Detaches all event listeners.
- Revokes Object URLs and removes SourceBuffers.

---

## 12. Browser / Core Isolation

- Core VME contracts contain zero DOM, `MediaSource`, or `SourceBuffer` types.
- Platform context injection enables 100% headless testing.

---

## 13. Tests

- `source-buffer-appender.test.ts`: 7/7 PASS.
- `media-source-manager.test.ts`: 6/6 PASS.
- `browser-capability-probe.test.ts`: 8/8 PASS.
- Total Stage 6 browser adapter tests: **21/21 PASS**.
- All Adaptive VOD core tests: **156/156 PASS**.

---

## 14. Verification Results

```text
pnpm typecheck                                                 PASS (0 errors)
pnpm test packages/media-engine/src/adapters/browser/adaptive/ PASS (3 test files, 21/21 tests)
pnpm test packages/media-engine/src/adaptive-vod/tests/        PASS (12 test files, 156/156 tests)
pnpm build                                                     PASS (ESM & DTS built cleanly in 17s)
git diff --check                                               PASS (Clean)
git diff -- apps/village                                       PASS (Untouched)
```

---

## 15. Village Isolation

`apps/village` is **100% UNTOUCHED**.

---

## 16. Architectural Deviations

**NONE**.

---

## 17. Remaining Stage 6 Work

The following remain intentionally unimplemented and are scheduled for subsequent stages:
- **Stage 6C**: HTMLMediaElement Event Bridge & Frame Observation (`FramePresentationObserver`).
- **Stage 6D**: Concrete `BrowserAdaptivePlaybackAdapter` Composition & Full Runtime Verification.
