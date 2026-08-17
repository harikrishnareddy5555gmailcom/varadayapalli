# Village Status Feature Modernization — Changelog

This document tracks all completed phases, component refactors, architectural improvements, and changelog entries for the Village Status (Stories) modernization initiative.

---

## 📌 Phase 1: Architecture & Scaffold Foundation
- **Date**: July 31, 2026
- **Status**: Completed

### Changes Made
- Established feature folder structure under `src/features/status/`:
  - `components/` (StatusAvatar, StatusRing, StatusProgressBar, StatusPlayer, StatusViewer, StatusComposer, etc.)
  - `services/` (StatusQueueService, StatusCacheService, StatusCompressionService, StatusThumbnailGenerator, etc.)
  - `hooks/` (useStatusQueue, useStatusViewer, useStatusUploader, useStatusGestures, etc.)
  - `adapters/` (StatusSupabaseAdapter, StatusStorageAdapter)
- Created clean scaffold placeholders for modular Status components and registered them safely in `VillageStatusBar.tsx`.

### Files Modified / Created
- Created 27 modular scaffold files under `src/features/status/`
- Modified `src/components/VillageStatusBar.tsx` to register scaffold imports safely.

### Known Limitations
- High-level orchestration remained in `VillageStatusBar.tsx` to ensure zero breaking changes during scaffold phase.

---

## 📌 Phase 2: Upload Queue Modernization & Resilience
- **Date**: July 31, 2026
- **Status**: Completed & Verified

### Changes Made
- Modernized upload queue with `StatusQueueService.ts` operating on IndexedDB object store `upload_jobs` (v2).
- Persisted raw `File` / `Blob` media objects directly in IndexedDB instead of runtime memory.
- Added automatic stuck job recovery (`recoverStuckJobs`) on application startup for interrupted uploads.
- Handled IndexedDB `QuotaExceededError` gracefully with fallback metadata-only saving.
- Refactored `uploadQueueService.ts` and `UploadContext.tsx` to delegate all state and storage operations to `StatusQueueService.ts`.

### Files Modified / Created
- Created: `src/features/status/services/StatusQueueService.ts`
- Modified: `src/services/uploadQueueService.ts`, `src/contexts/UploadContext.tsx`

### Known Limitations
- Browser private browsing/incognito mode imposes lower origin storage quotas (typically 50-100MB).

---

## 📌 Phase 3: Media Compression Modernization
- **Date**: July 31, 2026
- **Status**: Completed & Verified

### Changes Made
- Optimized image compression preset (`status`) to 2160p (4K UHD) max bounds, `0.88` quality, and ~800KB target size in `imageCompression.ts`.
- Enhanced video compressor in `videoProcessor.ts` with adaptive resolution bitrates (480p SD: 1.2Mbps, 720p HD: 2.5Mbps, 1080p HD: 4.5Mbps).
- Added multi-codec browser detection supporting WebM (VP9/VP8) on Chrome/Firefox/Edge and H.264/AAC MP4 on iOS Safari.
- Added automatic video thumbnail file extraction helper (`extractVideoThumbnailFile`).
- Hooked `StatusCompressionService.ts` and `StatusThumbnailGenerator.ts` to core image & video engines.

### Files Modified / Created
- Modified: `src/lib/imageCompression.ts`, `src/services/videoProcessor.ts`, `src/features/status/services/StatusCompressionService.ts`, `src/features/status/services/StatusThumbnailGenerator.ts`

### Known Limitations
- Browsers without canvas `captureStream` support (very old legacy browsers) fall back to original uncompressed file uploads.

---

## 📌 Phase 4A: Premium Story Viewer UX
- **Date**: July 31, 2026
- **Status**: Completed & Verified

### Changes Made
- **StatusRing**: Modernized with dynamic SVG gradient rings (`emerald-500`/`cyan-500` for unviewed, `amber-400` for pinned) and multi-segment tracking.
- **StatusAvatar**: Enhanced with group hover scaling, initial character fallback, and lazy loading.
- **StatusProgressBar**: Implemented 60 FPS `requestAnimationFrame` progress bars with segment tracking, pause support, and ARIA accessibility.
- **StatusViewer**: Built media display engine featuring blur-up placeholder transitions (`blur(12px)` -> `blur-0`), loading skeleton spinner, video auto-play, and GPU hardware acceleration (`will-change: transform`).
- **StatusPlayer**: Created full story player container with drag-to-dismiss (`swipe down`), horizontal author group swiping, long-press pause, keyboard navigation (`ArrowLeft`, `ArrowRight`, `Space`, `Escape`), and backdrop blur modal.
- **StatusPreloader**: Integrated preloader service to cache upcoming story media in background for zero-flicker transitions.
- **useStatusGesture**: Built gesture hook managing tap left (30% area) / right (70% area), long press (>250ms hold) to pause, and vertical/horizontal swiping.

### Files Modified / Created
- Created/Updated:
  - `src/features/status/components/StatusRing.tsx`
  - `src/features/status/components/StatusAvatar.tsx`
  - `src/features/status/components/StatusProgressBar.tsx`
  - `src/features/status/components/StatusPlayer.tsx`
  - `src/features/status/components/StatusViewer.tsx`
  - `src/features/status/services/StatusPreloader.ts`
  - `src/features/status/hooks/useStatusGesture.ts`
  - `src/features/status/hooks/useStatusViewer.ts`

### Known Limitations
- Background tab audio throttling by mobile OS browsers may pause audio playback until user switches back to active tab.

---
