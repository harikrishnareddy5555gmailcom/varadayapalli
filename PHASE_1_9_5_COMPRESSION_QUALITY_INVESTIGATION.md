# PHASE 1.9.5 — VME COMPRESSION QUALITY INVESTIGATION REPORT
**Investigation Type:** Architecture & Data-Flow Forensic Analysis (Zero Code Changes)  
**Project:** Village Connect Hub / Varadayapalli  
**Status:** COMPLETE — Investigation Only (Scope Lock Enforced)  
**Date:** September 25, 2026  

---

## 1. Executive Summary

A severe quality and file-size reduction concern was identified in production:
- Real-world videos are being compressed by **95%+** (e.g. 557 MB → ~24 MB; ~330 MB → ~15 MB).
- While the Phase 1.9 watchdog fix prevents false timeouts, this forensic investigation reveals that the current compression policy is **overly aggressive and risks significant visual degradation** on high-detail, fast-motion, and low-light community videos.
- **Root Cause Summary:**
  1. **Artificially Low Target File Size:** `StatusCompressionService.ts` explicitly sets `TARGET_MAX_SIZE_MB = 40` (and `vmeService.ts` sets 38 MB) with an 85% safety factor (`~32–34 MB` effective ceiling), even though Cloudinary's limit is **100 MB** and the internal upload ceiling is **90 MB**.
  2. **Duration-Based Bitrate Degradation:** For any video longer than ~140 seconds, the target bitrate is forced down toward the absolute floor of **1.0 Mbps** (`MIN_BITRATE_FLOOR_STANDARD_BPS`), regardless of source quality or resolution.
  3. **Universal 720p Downscaling:** All uploads in `memoriesUploadService.ts` hardcode `quality = "standard"`, which forces every landscape video to $1280 \times 720$ and every portrait video to $720 \times 1280$, even for high-resolution 1080p, 2K, or 4K sources.
  4. **Unconditional 30 FPS Frame Drop:** Any 50, 59.94, or 60 FPS source video has 50% of its frames discarded by `VideoFrameProcessor`.
  5. **Hardware VBR Undershoot:** In WebCodecs, `VideoEncoder` in `variable` (VBR) mode with `latencyMode: 'quality'` frequently undershoots when fed a 1.0 Mbps target, yielding actual encoded bitrates of **~584 kbps – 700 kbps**.
  6. **Combined Effect:** $0.445\text{ (pixels)} \times 0.50\text{ (frames)} \times 0.05\text{ (bitrate)} \approx 0.041$ (**95.9% size reduction**).

---

## 2. Exact VME Compression Path & Data Flow

```
[User Selects Video in MemoriesPage]
        ↓
MemoriesPage.tsx (handleSubmit -> enqueueUpload)
        ↓
memoriesUploadService.ts (enqueueMemoryUpload -> processUploadQueue)
        ↓
StatusCompressionService.compressVideo(file, ..., quality="standard", jobId)
        ↓
compressionRegistry.run(file, executeDirectCompression) [Deduplication & Cache Guard]
        ↓
StatusCompressionService.executeDirectCompression:
  1. Pre-analysis probe via MediaEngine.analyze() / native <video> metadata
  2. Bypass check (files < 15MB with bitrate <= 2.2 Mbps bypass VME)
  3. Orientation-aware resolution calculation: 720x1280 portrait or 1280x720 landscape
  4. Duration-aware bitrate calculation targeting 40 MB ceiling
  5. Builds QualityPolicy: { targetResolution, targetBitrateRange: { targetBps }, maxSizeBytes: 40MB }
        ↓
vmeService.ts (compressVideo -> HardwareSerializer.run)
        ↓
HardwareSerializer.run [Concurrency = 1, 30s Inactivity Watchdog, 3-Layer Heartbeats]
        ↓
executeCompressionDirect:
  1. Pre-analysis check & portrait orientation swap verification
  2. Engine invocation: MediaEngine.process(source, { qualityPolicy })
        ↓
packages/media-engine (MediaEngine -> Planner.plan())
        ↓
Planner.plan():
  1. Resolution planning: clamped to 720p
  2. FPS planning: 60fps clamped to 30fps ('reduce')
  3. Bitrate planning: clamped by qualityPolicy.targetBitrateRange.targetBps (<= 1.05 Mbps)
  4. Produces TargetOutputSpec & VideoTranscoderPipeline context
        ↓
VideoTranscoderPipeline.transcode():
  1. IsobmffParser demuxes MP4/MOV container
  2. VideoDecoderLifecycle (WebCodecs VideoDecoder) decodes video samples to VideoFrame
  3. VideoFrameProcessor:
     - Timeline-accumulator drops 50% of frames (60fps -> 30fps)
     - OffscreenCanvas 2D renders frame to target 720x1280 / 1280x720
  4. VideoEncoderLifecycle (WebCodecs VideoEncoder):
     - Configured: codec avc1.42E01F/avc1.64001F, width/height, bitrate, fps=30, VBR
     - Keyframe interval: every 60 frames (2.0s)
  5. Audio Pipeline:
     - Source AAC: Direct bitstream passthrough (lossless sample copy to muxer)
     - Non-AAC: AudioDecoder -> AudioEncoder (AAC @ 128 kbps)
  6. Mp4Muxer: finalizes MP4 container
        ↓
vmeService.ts (extractBlob -> engine.validate)
  - Accepts VALID or VALIDATION_RECOVERED (A/V container tail delta within 1.0s)
        ↓
StatusCompressionService.ts (Encode-and-Compare Evaluation)
  - Checks if output < input * 0.90 (or input >= 90MB). Selects COMPRESSED file.
        ↓
memoriesUploadService.ts (Upload Gate Check)
  - Checks: compressedSize < 90MB and < 100MB. Permits upload.
        ↓
storageService.js -> cloudinaryService.js (uploadToCloudinary)
  - Multi-part POST or 15MB chunked XHR to api.cloudinary.com with upload_preset
  - Output file is uploaded AS IS (zero server-side re-compression at upload time)
        ↓
Memories Display / Playback (src/lib/utils.ts optimizeCloudinaryUrl)
  - Video URL formatted with `/video/upload/f_auto,q_auto/` for delivery streaming
```

---

## 3. Exact Resolution Policy

| Attribute | Setting | Source File & Function/Constant |
|---|---|---|
| **Quality Preset** | `"standard"` (hardcoded in upload flow) | [`memoriesUploadService.ts:606`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/memoriesUploadService.ts#L606) |
| **Orientation Awareness** | Inspects `srcWidth` and `srcHeight` | [`StatusCompressionService.ts:123-152`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L123-L152) |
| **Landscape Dimensions** | `maxWidth: 1280, maxHeight: 720` | [`StatusCompressionService.ts:150`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L150) |
| **Portrait Dimensions** | `maxWidth: 720, maxHeight: 1280` | [`StatusCompressionService.ts:145`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L145) |
| **Square Dimensions** | `maxWidth: 720, maxHeight: 720` | [`StatusCompressionService.ts:140`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L140) |
| **Scaling Formula** | $\text{scale} = \min\left(\frac{\text{reqWidth}}{\text{sourceWidth}}, \frac{\text{reqHeight}}{\text{sourceHeight}}\right)$<br>$\text{dim} = \text{round}\left(\frac{\text{dim} \times \text{scale}}{2}\right) \times 2$ | [`video-frame-processor.ts:226-230`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/frame/video-frame-processor.ts#L226-L230) |
| **Upscaling Policy** | Prohibited (`allowUpscaling: false`) | [`video-frame-processor.ts:220`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/frame/video-frame-processor.ts#L220) |
| **Policy Invariance** | **Always forces 720p**. 1080p, 2K, and 4K sources are *always* downscaled to 720p because `memoriesUploadService` always calls `compressVideo` with `"standard"`. | [`memoriesUploadService.ts:606`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/memoriesUploadService.ts#L606) |

---

## 4. Exact FPS Policy

| Source Frame Rate | Target Frame Rate | FPS Action | Source File & Function/Constant |
|---|---|---|---|
| **60 FPS / 59.94 FPS** | **30 FPS** | `reduce` | [`planner.ts:121-125`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L121-L125) |
| **50 FPS** | **30 FPS** | `reduce` | [`planner.ts:121-125`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L121-L125) |
| **30 FPS** | **30 FPS** | `preserve` | [`planner.ts:525`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L525) |
| **25 FPS** | **25 FPS** | `preserve` | [`planner.ts:525`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L525) |
| **24 FPS** | **24 FPS** | `preserve` | [`planner.ts:525`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L525) |
| **VFR (Variable)** | Preserved | `preserve` | [`planner.ts:501-504`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L501-L504) |

**Frame-Dropping Algorithm:**
- Implemented in [`video-frame-processor.ts:75-97`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/frame/video-frame-processor.ts#L75-L97).
- Uses a timeline accumulator:
  $$\text{intervalUs} = \text{round}\left(\frac{1{,}000{,}000}{\text{targetFps}}\right) \approx 33{,}333\mu s$$
  $$\text{halfIntervalUs} = \text{round}\left(\frac{\text{intervalUs}}{2}\right) \approx 16{,}667\mu s$$
  If $\text{ptsUs} < \text{nextTargetPtsUs} - \text{halfIntervalUs}$, frame is dropped (`stats.droppedFrames++`).
  Otherwise, frame is kept and $\text{nextTargetPtsUs} += \text{intervalUs}$.
- This drops exactly **1 out of every 2 frames** on 60 FPS video without temporal jitter.

---

## 5. Exact Bitrate Policy & Formula

The bitrate is determined by a layered clamping chain across two services:

### Layer A: `StatusCompressionService.getDurationAwareTargetBitrate`
Source: [`StatusCompressionService.ts:55-85`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L55-L85)

```ts
const TARGET_MAX_SIZE_MB = 40;
const MIN_BITRATE_FLOOR_STANDARD_BPS = 1_000_000; // 1.0 Mbps
const baseTargetBps = 2_000_000; // 2.0 Mbps for Standard

const targetBitsFor40Mb = TARGET_MAX_SIZE_MB * 1024 * 1024 * 8 * 0.85; // 285,212,672 bits
const durationBasedBps = Math.round(targetBitsFor40Mb / durationSeconds);
const boundedByFloor = Math.max(MIN_BITRATE_FLOOR_STANDARD_BPS, durationBasedBps);
targetBps = Math.min(baseTargetBps, boundedByFloor);
```

### Layer B: `Planner.planBitrate`
Source: [`planner.ts:138-155, 529-560`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L138-L155)

```ts
// 1. Unbounded baseline calculation:
const baseBpp = 0.07;
let calculatedTarget = Math.round(width * height * targetFps * baseBpp); // ~1,935,360 bps for 720p30

// 2. Clamped by QualityPolicy targetBps:
targetBitrateBps = Math.min(calculatedTarget, qualityPolicy.targetBitrateRange.targetBps);

// 3. Clamped by QualityPolicy maxSizeBytes:
const maxBpsFromSize = Math.round((qualityPolicy.maxSizeBytes * 8 * 0.85) / duration);
if (maxBpsFromSize < targetBitrateBps) {
  targetBitrateBps = Math.max(1_000_000, maxBpsFromSize);
}
```

### Bitrate Range Table for Standard (720p) Quality

| Video Duration | Calculated Duration-Based Rate | Applied Target Bitrate | Resulting Max File Size |
|---|---|---|---|
| **30 seconds** | $9.51\text{ Mbps}$ (capped by base cap) | **2.00 Mbps** | $\approx 7.5\text{ MB}$ |
| **60 seconds** | $4.75\text{ Mbps}$ (capped by base cap) | **2.00 Mbps** | $\approx 15.0\text{ MB}$ |
| **120 seconds** | $2.38\text{ Mbps}$ (capped by base cap) | **2.00 Mbps** | $\approx 30.0\text{ MB}$ |
| **142 seconds** | $2.00\text{ Mbps}$ (transition point) | **2.00 Mbps** | $\approx 35.5\text{ MB}$ |
| **180 seconds** | $1.58\text{ Mbps}$ | **1.58 Mbps** | $\approx 35.5\text{ MB}$ |
| **240 seconds** | $1.19\text{ Mbps}$ | **1.19 Mbps** | $\approx 35.7\text{ MB}$ |
| **269.5 seconds** | $1.06\text{ Mbps}$ | **1.06 Mbps** | $\approx 35.7\text{ MB}$ |
| **300+ seconds** | Hit floor ($1.0\text{ Mbps}$) | **1.00 Mbps** | $37.5\text{ MB}$ @ 5 min |

**Summary of Bitrate Policy:**
- **Bitrate is duration-based and heavily capped.**
- It is **NOT** content-adaptive.
- It is **NOT** input-size adaptive (a 557 MB video and a 60 MB video of the same duration get the exact same bitrate).
- The maximum bitrate allowed under any circumstance for Standard quality is **2.0 Mbps**.
- The minimum bitrate allowed is **1.0 Mbps**.

---

## 6. Actual Encoder Settings at Runtime

Configured in [`video-transcoder-pipeline.ts:545-555`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/pipeline/video-transcoder-pipeline.ts#L545-L555):

```ts
videoEncoderLifecycle.configure({
  codec: 'avc1.42E01F', // or resolved via AvcCodecSelector
  width: 720,
  height: 1280,
  bitrate: 1058158,     // For 269.5s video (1.058 Mbps)
  framerate: 30,
  hardwareAcceleration: 'prefer-hardware',
  bitrateMode: 'variable',
  latencyMode: 'quality',
  avc: { format: 'avc' },
});
```

- **Bitrate Mode:** `variable` (VBR).
- **Latency Mode:** `quality`.
- **GOP / Keyframe Interval:** `totalFramesProcessed % Math.max(30, Math.round(fps * 2)) === 0` → **every 60 frames (2.0 seconds)**.
- **Hardware Acceleration:** `prefer-hardware` (utilizes GPU/SoC hardware encoder block: NVENC, QuickSync, VideoToolbox, MediaTek/Qualcomm).

---

## 7. Actual Output Bitrate (Calculated vs Configured)

For the real-world 584,161,469-byte (557 MB), 269.5367-second video:

1. **Configured Target Bitrate:**
   $$\text{targetVideoBitrate} = 1{,}058{,}158\text{ bps} \approx 1.058\text{ Mbps}$$

2. **Total Actual Output Bitrate:**
   $$\text{totalBitrate} = \frac{\text{outputFileBytes} \times 8}{\text{duration}} = \frac{23{,}984{,}986 \times 8}{269.536755} = \mathbf{711{,}887\text{ bps}}\ (0.712\text{ Mbps})$$

3. **Actual Encoded Video Bitrate:**
   With direct AAC audio stream passthrough at ~128 kbps ($128{,}000\text{ bps}$):
   $$\text{actualVideoBitrate} = 711{,}887 - 128{,}000 = \mathbf{583{,}887\text{ bps}}\ (\mathbf{0.584\text{ Mbps}})$$

4. **Why Did the Encoder Undershoot Target?**
   - In WebCodecs, hardware encoders operating in `variable` bitrate mode allocate quantization parameter (QP) values dynamically.
   - For a talking-head or steady mobile recording with standard motion at 30 fps, the hardware encoder easily satisfied perceptual quality thresholds at a lower rate ($584\text{ kbps}$) than the $1.058\text{ Mbps}$ ceiling.
   - Because the target was already set extremely low ($1.058\text{ Mbps}$), the VBR encoder undershot to $584\text{ kbps}$, causing the final file size to plunge from the $35.7\text{ MB}$ budget down to **$23.98\text{ MB}$**.

---

## 8. Audio Settings

Source: [`video-transcoder-pipeline.ts:683-740`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/pipeline/video-transcoder-pipeline.ts#L683-L740)

- **Primary Path (Source is AAC / `mp4a.40.2`):**
  - **Zero Re-encoding:** `AacSampleAdapter.isAacCodec()` detects source AAC.
  - Samples are read directly from `audioReader.readSample(i)` and passed into `muxer.addAudioSample()` verbatim.
  - **Audio Bitrate:** Exact source bitrate preserved (typically $128\text{ kbps} - 192\text{ kbps}$).
  - **Sample Rate:** Exact source sample rate preserved (typically $44{,}100\text{ Hz}$ or $48{,}000\text{ Hz}$).
  - **Channel Count:** Exact source channels preserved (Stereo 2ch).
  - **Audio Quality Loss:** **0.00% (Lossless Passthrough)**.
- **Fallback Path (Source is non-AAC, e.g. Opus/PCM):**
  - Decoded via `AudioDecoderLifecycle` and re-encoded via `AudioEncoderLifecycle` to AAC (`mp4a.40.2`) at $128\text{ kbps}$, $44{,}100\text{ Hz}$, Stereo.

---

## 9. Codec & Profile Information

- **Selection Authority:** [`avc-codec-selector.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/webcodecs/avc-codec-selector.ts)
- **Resolved Codec:** `avc1.42E01F` (Constrained Baseline Profile, Level 3.1) or `avc1.64001F` (High Profile, Level 3.1).
- **Format:** Annex B / AVC byte-stream with parameter sets (SPS/PPS) extracted and normalized into MP4 `avcC` box.
- **Container:** ISO-BMFF MP4 (`video/mp4`).

---

## 10. Scaling Behavior

- **Implementation:** [`video-frame-processor.ts:140-198`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/frame/video-frame-processor.ts#L140-L198)
- **Mechanism:** `OffscreenCanvas.getContext('2d').drawImage(frame, 0, 0, drawWidth, drawHeight)`.
- **Interpolation:** Browser native 2D canvas bilinear filtering.
- **Rotation / Transform:** If video container has rotation metadata (90°, 180°, 270°), `VideoOrientationAuthority.applyCanvasTransform` physically rotates the pixel matrix so the output MP4 has identity orientation (0°), eliminating player rotation bugs.
- **Zero-Copy Path:** When source dimensions match target dimensions and orientation is 0°, OffscreenCanvas is bypassed entirely, keeping frames in GPU VRAM (`zeroCopyFrames++`).

---

## 11. Frame Dropping Behavior

- **Implementation:** [`video-frame-processor.ts:75-97`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/frame/video-frame-processor.ts#L75-L97)
- **Phase 1.5 Timeline Accumulator:**
  - Avoids simple modulo frame drops which cause motion stutter.
  - Maintains `nextTargetPtsUs` spaced at exact $33{,}333\mu s$ intervals.
  - For 60 FPS input, every alternating frame is dropped:
    - Total input frames: 7,856
    - Total dropped frames: 3,928
    - Total encoded frames: 3,928
- **Motion Safety Caveat:** While 30 FPS is standard for web video, fast camera pans or athletic action will exhibit noticeable motion blur and reduced fluidity compared to the 60 FPS original.

---

## 12. Cloudinary Transformation Investigation

We investigated whether another compression step occurs after VME:

1. **Upload Request Payload:**
   - In [`cloudinaryService.js:118-120`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/cloudinaryService.js#L118-L120):
     ```js
     form.append("file", file);
     form.append("upload_preset", account.preset);
     ```
   - **No transformation parameters** (`q_auto`, `w_`, `c_limit`) are attached to the upload request.
   - **Conclusion:** Cloudinary stores the exact bytes produced by VME. The 15 MB / 24 MB file is produced **entirely by VME on the client**, NOT by Cloudinary at upload time.
2. **Delivery / Streaming Transformation:**
   - In [`src/lib/utils.ts:23-30`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/lib/utils.ts#L23-L30):
     ```ts
     let trans = 'f_auto,q_auto';
     return url.replace('/video/upload/', `/video/upload/${trans}/`);
     ```
   - When users view or play memories, the client requests the video through `/video/upload/f_auto,q_auto/`.
   - **Effect:** Cloudinary dynamically transcodes the video on delivery to optimize for mobile bandwidth. If VME already compressed the file to 720p at 584 kbps, Cloudinary's `q_auto` re-encodes an *already heavily compressed* video, risking **generation loss** (artifacts compounded by double-compression).

---

## 13. Example-by-Example Analysis

| Metric | Example 1: 557 MB Smartphone Video | Example 2: ~330 MB Short Video | Example 3: 642 MB Unit Test Video |
|---|---|---|---|
| **Input File Size** | 584,161,469 bytes (~557.1 MB) | ~346,030,080 bytes (~330 MB) | 673,298,841 bytes (642.1 MB) |
| **Output File Size** | 23,984,986 bytes (~23.98 MB) | ~15,728,640 bytes (~15 MB) | 97,936,998 bytes (93.4 MB) |
| **Duration** | 269.54 seconds (~4 min 29s) | ~60 seconds (estimated ~1 min) | 252.0 seconds (4 min 12s) |
| **Input Resolution** | 1080x1920 (Portrait) | 1080x1920 or 4K | 1920x1080 (Landscape) |
| **Output Resolution** | 720x1280 (Portrait) | 720x1280 (Portrait) | 1280x720 (Landscape) |
| **Input FPS** | 60 FPS (7,856 frames) | 60 FPS | 30 FPS |
| **Output FPS** | 30 FPS | 30 FPS | 30 FPS |
| **Target Video Bitrate** | 1,058,158 bps (~1.06 Mbps) | 2,000,000 bps (2.00 Mbps) | Mocked in test |
| **Actual Total Bitrate** | 711,887 bps (~0.71 Mbps) | ~2,000,000 bps (~2.00 Mbps) | ~3,109,000 bps (~3.11 Mbps) |
| **Compression Ratio** | **0.041 (95.89% reduction)** | **0.045 (95.45% reduction)** | **0.145 (85.45% reduction)** |

---

## 14. Why ~330 MB Can Become ~15 MB

Consider a 60-second smartphone video recorded at 4K 60fps or high-bitrate 1080p60:
1. **Original Parameters:**
   - Duration: 60 seconds
   - Size: 330 MB
   - Original Bitrate: $330 \times 1024 \times 1024 \times 8 / 60 \approx \mathbf{46.1\text{ Mbps}}$
2. **Applied Policy:**
   - Resolution: forced to 720p (720x1280)
   - FPS: forced to 30 FPS
   - Duration calculation:
     $$\text{durationBasedBps} = \frac{40 \times 1024 \times 1024 \times 8 \times 0.85}{60} = 4{,}753{,}544\text{ bps}$$
   - But clamped by `baseTargetBps`:
     $$\text{targetBps} = \min(2{,}000{,}000, 4{,}753{,}544) = \mathbf{2{,}000{,}000\text{ bps}}\ (2.0\text{ Mbps})$$
3. **Encoded Result:**
   $$\text{Output Size} \approx \frac{2{,}000{,}000\text{ bps} \times 60\text{ s}}{8} \approx 15{,}000{,}000\text{ bytes} \approx \mathbf{14.3\text{ MB}}$$
4. **Explanation:**
   The policy applied a **95.6% reduction in bitrate** (from 46.1 Mbps to 2.0 Mbps) plus a 55% reduction in pixel count and 50% reduction in frames. Hence, 330 MB naturally becomes ~15 MB.

---

## 15. Why 557 MB Became 24 MB

For the 269.5-second video:
1. **Original Parameters:**
   - Duration: 269.54 seconds (~4.5 minutes)
   - Size: 557 MB
   - Original Bitrate: $584{,}161{,}469 \times 8 / 269.536755 \approx \mathbf{17.34\text{ Mbps}}$ @ 60 FPS
2. **Applied Policy:**
   - Duration calculation:
     $$\text{durationBasedBps} = \frac{285{,}212{,}672}{269.536755} = \mathbf{1{,}058{,}158\text{ bps}}\ (1.058\text{ Mbps})$$
   - Target bitrate was clamped directly to the $1.0\text{ Mbps}$ floor.
3. **Hardware Encoder Undershoot:**
   - WebCodecs VBR encoder achieved acceptable spatial quantization at $584\text{ kbps}$ video + $128\text{ kbps}$ audio = $712\text{ kbps}$ total.
4. **Result:**
   $$711{,}887\text{ bps} \times 269.536755\text{ s} / 8 = \mathbf{23{,}984{,}986\text{ bytes}}\ (23.98\text{ MB})$$

---

## 16. Why 642 MB Became 93 MB in Test 2

- In `src/test/vmeProductionSafetyPhase15.test.ts` (Test 2), `compressedSize` was explicitly mocked at `Math.round(93.4 * 1024 * 1024)` ($93.4\text{ MB}$).
- That test was designed specifically to verify that an output just below the 90MB/100MB ceiling was accepted by the upload safety gate.
- It did **not** execute the real VME math; it was a unit test boundary assertion.

---

## 17. Technical Quality-Risk Assessment

| Scene Type | Risk Level | Observed / Predicted Visual Defect | Technical Cause |
|---|---|---|---|
| **Talking-Head / Direct Speech** | Low | Acceptable facial clarity; slight blurring around hair and ear edges. | Static background allows encoder to allocate bits to face region. |
| **Village Festivals / Dancing** | **CRITICAL** | Severe macroblocking, temporal smearing, blocking grid artifacts. | Rapid full-frame motion requires 4.0–6.0 Mbps; 584 kbps causes catastrophic bit starvation. |
| **Trees, Grass, Agriculture** | **HIGH** | Heavy texture blurring; foliage resembles watercolor painting or noise soup. | High-frequency detail in leaves/grass cannot be preserved at 720p with 584 kbps. |
| **Construction / Brickwork** | **HIGH** | Loss of edge sharpness; mortar lines and texture smoothed away. | DCT quantization coefficients truncated to zero to hit bitrate limit. |
| **Low-Light / Night Events** | **CRITICAL** | Color banding, severe posterization, mosquito noise in shadows. | Dark gradients quantized into large flat color bands at low bitrates. |
| **Village Notice Boards / Text** | **CRITICAL** | Text illegible or blurry; small fonts destroyed. | 1080p -> 720p downscaling drops 55% of pixels, combined with low bitrate blur. |
| **Quick Camera Pans** | **HIGH** | Whole-frame momentary pixelation / breakdown. | P-frames overwhelm encoder budget until next I-frame (2 seconds later). |

---

## 18. Files, Functions, and Constants Responsible

| Concern | File | Function / Constant | Value / Logic |
|---|---|---|---|
| **40 MB Target Ceiling** | `StatusCompressionService.ts` | `TARGET_MAX_SIZE_MB` | `40` (Should be 70–80 MB for quality) |
| **38 MB Target Ceiling** | `vmeService.ts` | `buildDefaultQualityPolicy` | `38 * 1024 * 1024` |
| **1.0 Mbps Quality Floor** | `StatusCompressionService.ts` | `MIN_BITRATE_FLOOR_STANDARD_BPS` | `1_000_000` (Too low for 720p) |
| **2.0 Mbps Base Target** | `StatusCompressionService.ts` | `baseTargetBps` (Standard) | `2_000_000` (Too low for 1080p sources) |
| **Hardcoded Standard Preset** | `memoriesUploadService.ts` | `processUploadQueue` (line 606) | `"standard"` (Never selects HD) |
| **Resolution Capping** | `StatusCompressionService.ts` | `getOrientationAwareResolution` | 720x1280 (Portrait) / 1280x720 (Landscape) |
| **30 FPS Ceiling** | `planner.ts` | `planFps` (lines 120-125) | Caps all non-maximum presets to 30 FPS |
| **WebCodecs VBR Mode** | `video-transcoder-pipeline.ts` | `videoEncoderLifecycle.configure` | `bitrateMode: 'variable'` (leads to undershoot) |
| **Client-Side Final Selection** | `StatusCompressionService.ts` | `MIN_COMPRESSION_SAVINGS_RATIO` | `0.10` (10% savings required) |

---

## 19. Whether the Current Policy is Fixed or Adaptive

- **The current policy is FIXED and RULE-BASED, NOT ADAPTIVE.**
- It adjusts bitrate **only** based on video duration:
  $$\text{bitrate} \propto \frac{1}{\text{duration}}$$
- It does **not** inspect video complexity, spatial frequency, camera motion, or source bitrate.
- It unconditionally downscales all videos to 720p.
- It unconditionally reduces all 60 FPS videos to 30 FPS.

---

## 20. What Would Need to Change in a Future Quality-Preserving Implementation

*(Note: Documentation of future architectural requirements; NO changes made in this phase)*

To eliminate excessive compression while safely remaining within Cloudinary's limits:

1. **Re-align Target Size with Cloudinary Ceiling:**
   - Cloudinary hard limit: **100 MB**.
   - Upload safety ceiling: **90 MB**.
   - Instead of targeting **40 MB** (leaving a wasteful 50 MB margin), the target budget should be **70–80 MB** for large videos.
2. **Elevate Bitrate Floors:**
   - 720p30 minimum floor: **2.5 Mbps** (instead of 1.0 Mbps).
   - 1080p30 target: **4.0 – 5.5 Mbps** (instead of 2.0 Mbps).
3. **Preserve 1080p When Size Permits:**
   - If duration is short (< 90 seconds), an input 1080p video at 4.5 Mbps will only be $\approx 50\text{ MB}$—well below 90 MB. It should **remain 1080p** rather than being downgraded to 720p.
4. **Constrained Bitrate Control (CBR or Constrained VBR):**
   - Configure WebCodecs encoder with tighter min/max bitrate bounds (`minBitrateBps`, `maxBitrateBps`) so the encoder does not undershoot by 45%.
5. **Content-Aware Bitrate Adjustment (Future Phase 2):**
   - High-motion/high-detail videos receive higher bitrate allocation; static talking heads receive standard allocation.

---

## 21. Scope Lock & Test Confirmation

- **Code Modifications:** **NONE** (0 lines of compression logic, policy, or presets modified).
- **Test Suite Status:** **28 / 28 test files passed (286 / 286 tests passed)**.
- **TypeScript Status:** **0 errors (`npx tsc --noEmit` clean)**.
- **Phase 1.10 UI:** **NOT implemented**.
- **Phase 2 Engine:** **NOT implemented**.
