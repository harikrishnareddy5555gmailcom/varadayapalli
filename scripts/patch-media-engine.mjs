/**
 * scripts/patch-media-engine.mjs
 *
 * Deterministic, idempotent postinstall & build-time patcher for @universal-media-engine/media-engine.
 * Ensures VME watchdog heartbeat hooks survive clean npm installs (rm -rf node_modules && npm install).
 *
 * Primary activity hooks injected:
 * - ENCODE_CHUNK
 * - ENCODE_FRAME
 * - FRAME_CLOSE
 * - DECODE_FRAME
 * - DECODE_SAMPLE
 * - DECODE_FLUSH
 * - DECODE_COMPLETE
 * - ENCODE_FLUSH_START
 * - ENCODE_FLUSH_COMPLETE
 * - AUDIO_SAMPLE (passthrough & transcode)
 * - AUDIO_FLUSH
 * - MUX_START
 * - MUX_FINALIZE
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

export function patchMediaEngine(options = {}) {
  const silent = options.silent ?? false;
  const targetPath = path.resolve(
    rootDir,
    'node_modules',
    '@universal-media-engine',
    'media-engine',
    'dist',
    'index.js'
  );

  if (!fs.existsSync(targetPath)) {
    if (!silent) {
      console.warn(`[VME-PATCH] Target file not found: ${targetPath} (node_modules may not be installed yet)`);
    }
    return { applied: false, alreadyPatched: false, exists: false };
  }

  let content = fs.readFileSync(targetPath, 'utf8');
  let patchedCount = 0;

  // 1-14. Heartbeat Instrumentation Hooks
  const needsHeartbeats = !content.includes('__vmeActiveRecordActivity');
  if (needsHeartbeats) {

  // 1. ENCODE_CHUNK hook
  const chunkTarget = `      onChunk: (chunk, metadata) => {
        chunkIndex++;
        tracker.onMuxedVideoSample(chunk.timestamp);`;
  const chunkReplacement = `      onChunk: (chunk, metadata) => {
        const cIdx = chunkIndex++;
        if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
          globalThis.__vmeActiveRecordActivity("ENCODE_CHUNK", { chunkIndex: cIdx, timestamp: chunk.timestamp });
        }
        if (cIdx < 5 || cIdx % 100 === 0 || cIdx >= videoSampleIndex.totalSamples - 5) {
          console.log(
            \`[VME][ENCODE][CHUNK] chunkIndex=\${cIdx}/\${videoSampleIndex.totalSamples} timestamp=\${chunk.timestamp} duration=\${chunk.duration ?? 0} byteLength=\${chunk.byteLength}\`
          );
        }
        tracker.onMuxedVideoSample(chunk.timestamp);`;
  if (content.includes(chunkTarget)) {
    content = content.replace(chunkTarget, chunkReplacement);
    patchedCount++;
  }

  // 2. ENCODE_FRAME hook
  const encodeFrameTarget = `          totalFramesProcessed++;
          encodedFrameCount++;
          if (totalFramesProcessed % 250 === 0 || totalFramesProcessed === 1) {`;
  const encodeFrameReplacement = `          totalFramesProcessed++;
          encodedFrameCount++;
          if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
            globalThis.__vmeActiveRecordActivity("ENCODE_FRAME", { frameIndex: totalFramesProcessed, ptsUs: framePts });
          }
          if (totalFramesProcessed % 250 === 0 || totalFramesProcessed === 1) {`;
  if (content.includes(encodeFrameTarget)) {
    content = content.replace(encodeFrameTarget, encodeFrameReplacement);
    patchedCount++;
  }

  // 3. FRAME_CLOSE hook
  const frameCloseTarget = `        closedFrameCount++;
        if (closedFrameCount < 5 || closedFrameCount % 100 === 0 || closedFrameCount >= videoSampleIndex.totalSamples - 5) {`;
  const frameCloseReplacement = `        const cCount = ++closedFrameCount;
        if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity && (cCount < 5 || cCount % 100 === 0 || cCount >= videoSampleIndex.totalSamples - 5)) {
          globalThis.__vmeActiveRecordActivity("FRAME_CLOSE", { closedCount: cCount });
        }
        if (cCount < 5 || cCount % 100 === 0 || cCount >= videoSampleIndex.totalSamples - 5) {`;
  if (content.includes(frameCloseTarget)) {
    content = content.replace(frameCloseTarget, frameCloseReplacement);
    patchedCount++;
  }

  // 4. DECODE_FRAME hook
  const decodeFrameTarget = `        const frameIndex = decodedFrameCount++;
        const framePts = frame.timestamp ?? 0;
        lastSuccessfulTimestampUs = framePts;
        if (frameIndex < 5 || frameIndex % 100 === 0 || frameIndex >= videoSampleIndex.totalSamples - 5) {`;
  const decodeFrameReplacement = `        const frameIndex = decodedFrameCount++;
        const framePts = frame.timestamp ?? 0;
        lastSuccessfulTimestampUs = framePts;
        if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
          globalThis.__vmeActiveRecordActivity("DECODE_FRAME", { frameIndex, ptsUs: framePts });
        }
        if (frameIndex < 5 || frameIndex % 100 === 0 || frameIndex >= videoSampleIndex.totalSamples - 5) {`;
  if (content.includes(decodeFrameTarget)) {
    content = content.replace(decodeFrameTarget, decodeFrameReplacement);
    patchedCount++;
  }

  // 5. DECODE_SAMPLE hook
  const decodeSampleTarget = `        if (i < 5 || i % 100 === 0 || i >= videoSampleIndex.totalSamples - 5) {
          console.log(
            \`[VME][DECODE][SAMPLE] sampleIndex=\${i}/\${videoSampleIndex.totalSamples} ptsUs=\${timing.ptsUs} durUs=\${timing.durationUs} key=\${timing.isKeyframe} decodeQueueSize=\${videoDecoderLifecycle.decodeQueueSize}\`
          );
        }`;
  const decodeSampleReplacement = `        if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity && (i % 50 === 0 || i < 5 || i >= videoSampleIndex.totalSamples - 5)) {
          globalThis.__vmeActiveRecordActivity("DECODE_SAMPLE", { sampleIndex: i, ptsUs: timing.ptsUs });
        }
        if (i < 5 || i % 100 === 0 || i >= videoSampleIndex.totalSamples - 5) {
          console.log(
            \`[VME][DECODE][SAMPLE] sampleIndex=\${i}/\${videoSampleIndex.totalSamples} ptsUs=\${timing.ptsUs} durUs=\${timing.durationUs} key=\${timing.isKeyframe} decodeQueueSize=\${videoDecoderLifecycle.decodeQueueSize}\`
          );
        }`;
  if (content.includes(decodeSampleTarget)) {
    content = content.replace(decodeSampleTarget, decodeSampleReplacement);
    patchedCount++;
  }

  // 6 & 7. DECODE_FLUSH & DECODE_COMPLETE hooks
  const decodeFlushTarget = `      console.log(
        \`[VME][DECODE][FLUSH] Starting direct VideoDecoder flush (decoded=\${decodedFrameCount})...\`
      );
      await videoDecoderLifecycle.flush();
      console.log(
        \`[VME][DECODE][COMPLETE] VideoDecoder flush complete, totalDecoded=\${decodedFrameCount}\`
      );`;
  const decodeFlushReplacement = `      console.log(
        \`[VME][DECODE][FLUSH] Starting direct VideoDecoder flush (decoded=\${decodedFrameCount})...\`
      );
      if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
        globalThis.__vmeActiveRecordActivity("DECODE_FLUSH", { decoded: decodedFrameCount });
      }
      await videoDecoderLifecycle.flush();
      console.log(
        \`[VME][DECODE][COMPLETE] VideoDecoder flush complete, totalDecoded=\${decodedFrameCount}\`
      );
      if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
        globalThis.__vmeActiveRecordActivity("DECODE_COMPLETE", { totalDecoded: decodedFrameCount });
      }`;
  if (content.includes(decodeFlushTarget)) {
    content = content.replace(decodeFlushTarget, decodeFlushReplacement);
    patchedCount++;
  }

  // 8 & 9. ENCODE_FLUSH_START & ENCODE_FLUSH_COMPLETE hooks
  const encodeFlushTarget = `      console.log(\`[VME][ENCODE][FLUSH_START] Starting direct VideoEncoder flush (encoded=\${encodedFrameCount})...\`);
      await videoEncoderLifecycle.flush();
      console.log(\`[VME][ENCODE][FLUSH_COMPLETE] VideoEncoder flush complete\`);`;
  const encodeFlushReplacement = `      console.log(\`[VME][ENCODE][FLUSH_START] Starting direct VideoEncoder flush (encoded=\${encodedFrameCount})...\`);
      if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
        globalThis.__vmeActiveRecordActivity("ENCODE_FLUSH_START", { encoded: encodedFrameCount });
      }
      await videoEncoderLifecycle.flush();
      console.log(\`[VME][ENCODE][FLUSH_COMPLETE] VideoEncoder flush complete\`);
      if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
        globalThis.__vmeActiveRecordActivity("ENCODE_FLUSH_COMPLETE", { totalEncoded: encodedFrameCount });
      }`;
  if (content.includes(encodeFlushTarget)) {
    content = content.replace(encodeFlushTarget, encodeFlushReplacement);
    patchedCount++;
  }

  // 10 & 11. AUDIO_SAMPLE (passthrough and transcode) hooks
  const audioPassthroughTarget = `          for (let i = 0; i < totalAudioSamples; i++) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);`;
  const audioPassthroughReplacement = `          for (let i = 0; i < totalAudioSamples; i++) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity && (i % 100 === 0 || i === 0)) {
              globalThis.__vmeActiveRecordActivity("AUDIO_SAMPLE", { sampleIndex: i, isPassthrough: true });
            }
            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);`;
  if (content.includes(audioPassthroughTarget)) {
    content = content.replace(audioPassthroughTarget, audioPassthroughReplacement);
    patchedCount++;
  }

  const audioTranscodeTarget = `        } else {
          for (let i = 0; i < totalAudioSamples; i++) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);`;
  const audioTranscodeReplacement = `        } else {
          for (let i = 0; i < totalAudioSamples; i++) {
            context.throwIfCancelled();
            if (runtimeError) throw runtimeError;
            if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity && (i % 100 === 0 || i === 0)) {
              globalThis.__vmeActiveRecordActivity("AUDIO_SAMPLE", { sampleIndex: i, isPassthrough: false });
            }
            const timing = audioResolver.resolveSampleTiming(i);
            tracker.onSourceAudioSample(i, timing.ptsUs);`;
  if (content.includes(audioTranscodeTarget)) {
    content = content.replace(audioTranscodeTarget, audioTranscodeReplacement);
    patchedCount++;
  }

  // 12. AUDIO_FLUSH hook
  const audioFlushTarget = `          await audioDecoderLifecycle.flush();
          await audioEncoderLifecycle.flush();`;
  const audioFlushReplacement = `          if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
            globalThis.__vmeActiveRecordActivity("AUDIO_FLUSH", {});
          }
          await audioDecoderLifecycle.flush();
          await audioEncoderLifecycle.flush();`;
  if (content.includes(audioFlushTarget)) {
    content = content.replace(audioFlushTarget, audioFlushReplacement);
    patchedCount++;
  }

  // 13 & 14. MUX_START & MUX_FINALIZE hooks
  const muxTarget = `      const resultBlob = await muxer.finalize();`;
  const muxReplacement = `      if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
        globalThis.__vmeActiveRecordActivity("MUX_START", {});
      }
      const resultBlob = await muxer.finalize();
      if (typeof globalThis !== "undefined" && globalThis.__vmeActiveRecordActivity) {
        globalThis.__vmeActiveRecordActivity("MUX_FINALIZE", { size: resultBlob.size });
      }`;
  if (content.includes(muxTarget)) {
    content = content.replace(muxTarget, muxReplacement);
    patchedCount++;
  }
  } // End of needsHeartbeats block

  // 15. Symmetrical Portrait/Landscape Orientation Swap (prevents 720x406 distortion bug)
  const orientationTarget = `        if (targetResolution.height > targetResolution.width && maxW > maxH) {
          const tmp = maxW;
          maxW = maxH;
          maxH = tmp;
        }`;
  const orientationReplacement = `        if (targetResolution.height > targetResolution.width && maxW > maxH) {
          const tmp = maxW;
          maxW = maxH;
          maxH = tmp;
        } else if (targetResolution.width > targetResolution.height && maxH > maxW) {
          const tmp = maxW;
          maxW = maxH;
          maxH = tmp;
        }`;
  if (
    !content.includes('targetResolution.width > targetResolution.height && maxH > maxW') &&
    content.includes(orientationTarget)
  ) {
    content = content.replace(orientationTarget, orientationReplacement);
    patchedCount++;
    if (!silent) {
      console.log('[VME-PATCH] Applied symmetrical orientation fix (eliminated 720x406 distortion).');
    }
  }

  // 16. GREEN #1: Throttle high-frequency [VME][ENCODE][WAIT] logging in index.js
  const waitCountTarget = `      let waitCount = 0;`;
  const waitCountReplacement = `      let waitCount = 0, lastWaitLogTime = 0;`;
  if (content.includes(waitCountTarget) && !content.includes('lastWaitLogTime = 0')) {
    content = content.replace(waitCountTarget, waitCountReplacement);
    patchedCount++;
  }

  const waitLoopTarget = `          waitCount++;
          if (waitCount === 1 || waitCount % 50 === 0) {
            const reason = videoDecoderLifecycle.decodeQueueSize > 24 ? "decodeQueueSize" : videoEncoderLifecycle.encodeQueueSize > 24 ? "encodeQueueSize" : "activeFramesMax";
            console.log(
              \`[VME][ENCODE][WAIT] reason=\${reason} decodeQueueSize=\${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=\${videoEncoderLifecycle.encodeQueueSize} activeFrameCount=\${videoDecoderLifecycle.activeFrameCount}\`
            );
          }`;
  const waitLoopReplacement = `          const __now = performance.now();
          const __isDebug = typeof globalThis !== "undefined" && Boolean(globalThis.__VME_DEBUG__);
          if (__isDebug || (__now - lastWaitLogTime >= 1000)) {
            lastWaitLogTime = __now;
            const reason = videoDecoderLifecycle.decodeQueueSize > 24 ? "decodeQueueSize" : videoEncoderLifecycle.encodeQueueSize > 24 ? "encodeQueueSize" : "activeFramesMax";
            console.log(
              \`[VME][ENCODE][WAIT] reason=\${reason} decodeQueueSize=\${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=\${videoEncoderLifecycle.encodeQueueSize} activeFrameCount=\${videoDecoderLifecycle.activeFrameCount}\`
            );
          }`;
  if (content.includes(waitLoopTarget)) {
    content = content.replace(waitLoopTarget, waitLoopReplacement);
    patchedCount++;
    if (!silent) {
      console.log('[VME-PATCH] Applied GREEN #1: Throttled [VME][ENCODE][WAIT] diagnostic logging in dist/index.js.');
    }
  }

  // 17. GREEN #2: Pass batchWindowBytes: 524288 (512 KB) to AudioSampleReader in index.js
  const audioReaderTarget = `      audioReader = new AudioSampleReader({ payload, sampleIndex: audioSampleIndex });`;
  const audioReaderReplacement = `      audioReader = new AudioSampleReader({ payload, sampleIndex: audioSampleIndex, batchWindowBytes: 524288 });`;
  if (content.includes(audioReaderTarget)) {
    content = content.replace(audioReaderTarget, audioReaderReplacement);
    patchedCount++;
    if (!silent) {
      console.log('[VME-PATCH] Applied GREEN #2: Configured 512 KB batch window for AudioSampleReader in dist/index.js.');
    }
  }

  // 18. YELLOW #1 (Y1): MessageChannel backpressure scheduler in index.js
  const indexSchedulerDecl = `      let waitCount = 0, lastWaitLogTime = 0;
      const backpressureScheduler = typeof MessageChannel !== "undefined" ? (() => {
        const channel = new MessageChannel();
        let resolveTick = null;
        channel.port1.onmessage = () => {
          const cb = resolveTick;
          resolveTick = null;
          if (cb) cb();
        };
        let consecutiveTicks = 0;
        let lastYieldTime = performance.now();
        return {
          tick: () => {
            consecutiveTicks++;
            const now = performance.now();
            if (consecutiveTicks >= 32 || now - lastYieldTime >= 16) {
              consecutiveTicks = 0;
              lastYieldTime = now;
              return new Promise((r) => setTimeout(r, 1));
            }
            return new Promise((r) => {
              resolveTick = r;
              channel.port2.postMessage(null);
            });
          },
          dispose: () => {
            resolveTick = null;
            channel.port1.onmessage = null;
            channel.port1.close();
            channel.port2.close();
          }
        };
      })() : {
        tick: () => new Promise((r) => setTimeout(r, 1)),
        dispose: () => {}
      };`;
  if (content.includes('let waitCount = 0, lastWaitLogTime = 0;') && !content.includes('backpressureScheduler =')) {
    content = content.replace('let waitCount = 0, lastWaitLogTime = 0;', indexSchedulerDecl);
    patchedCount++;
  }

  const indexWaitTickOld = `          await new Promise((r) => setTimeout(r, 1));
        }`;
  const indexWaitTickNew = `          await backpressureScheduler.tick();
        }`;
  if (content.includes(indexWaitTickOld)) {
    content = content.replace(indexWaitTickOld, indexWaitTickNew);
    patchedCount++;
    if (!silent) {
      console.log('[VME-PATCH] Applied YELLOW #1 (Y1): MessageChannel backpressure scheduler in dist/index.js.');
    }
  }

  const indexLoopEndOld = `        videoDecoderLifecycle.decode({
          type: timing.isKeyframe ? "key" : "delta",
          timestamp: timing.ptsUs,
          duration: timing.durationUs,
          data: preparedBytes
        });
      }`;
  const indexLoopEndNew = `        videoDecoderLifecycle.decode({
          type: timing.isKeyframe ? "key" : "delta",
          timestamp: timing.ptsUs,
          duration: timing.durationUs,
          data: preparedBytes
        });
      }
      backpressureScheduler.dispose();`;
  if (content.includes(indexLoopEndOld) && !content.includes('backpressureScheduler.dispose();')) {
    content = content.replace(indexLoopEndOld, indexLoopEndNew);
    patchedCount++;
  }

  // 19. Runtime diagnostic version banner
  const runtimeMarker = '[VME][RUNTIME][VERSION] 1.0.4-p2-y1-messagechannel active_bundle_patched';
  const prevGreenMarker = '[VME][RUNTIME][VERSION] 1.0.3-p2-green-optimized active_bundle_patched';
  const baselineMarker = '[VME][RUNTIME][VERSION] 1.0.2-p2-adaptive active_bundle_patched';
  if (!content.includes(baselineMarker)) {
    const banner = `if (typeof console !== "undefined" && console.info) { console.info("${baselineMarker}"); console.info("${runtimeMarker}"); }\n`;
    content = banner + content;
    patchedCount++;
  } else if (!content.includes(runtimeMarker)) {
    if (content.includes(prevGreenMarker)) {
      content = content.replace(prevGreenMarker, `${prevGreenMarker}"); console.info("${runtimeMarker}`);
    } else {
      content = content.replace(baselineMarker, `${baselineMarker}"); console.info("${runtimeMarker}`);
    }
    patchedCount++;
  }

  // Patch chunk-6CFHGSCK.js for AudioSampleReader 512 KB bounded batch window, wait loop throttling, and MessageChannel scheduler
  const chunkPath = path.resolve(
    rootDir,
    'node_modules',
    '@universal-media-engine',
    'media-engine',
    'dist',
    'chunk-6CFHGSCK.js'
  );
  let chunkPatched = 0;
  if (fs.existsSync(chunkPath)) {
    let chunkContent = fs.readFileSync(chunkPath, 'utf8');

    // chunk waitCount decl & scheduler decl
    const chunkSchedulerDecl = `      let waitCount = 0, lastWaitLogTime = 0;
      const backpressureScheduler = typeof MessageChannel !== "undefined" ? (() => {
        const channel = new MessageChannel();
        let resolveTick = null;
        channel.port1.onmessage = () => {
          const cb = resolveTick;
          resolveTick = null;
          if (cb) cb();
        };
        let consecutiveTicks = 0;
        let lastYieldTime = performance.now();
        return {
          tick: () => {
            consecutiveTicks++;
            const now = performance.now();
            if (consecutiveTicks >= 32 || now - lastYieldTime >= 16) {
              consecutiveTicks = 0;
              lastYieldTime = now;
              return new Promise((r) => setTimeout(r, 1));
            }
            return new Promise((r) => {
              resolveTick = r;
              channel.port2.postMessage(null);
            });
          },
          dispose: () => {
            resolveTick = null;
            channel.port1.onmessage = null;
            channel.port1.close();
            channel.port2.close();
          }
        };
      })() : {
        tick: () => new Promise((r) => setTimeout(r, 1)),
        dispose: () => {}
      };`;
    if (chunkContent.includes('let waitCount = 0') && !chunkContent.includes('backpressureScheduler =')) {
      if (chunkContent.includes('let waitCount = 0, lastWaitLogTime = 0;')) {
        chunkContent = chunkContent.replace('let waitCount = 0, lastWaitLogTime = 0;', chunkSchedulerDecl);
      } else if (chunkContent.includes('let waitCount = 0;')) {
        chunkContent = chunkContent.replace('let waitCount = 0;', chunkSchedulerDecl);
      }
      chunkPatched++;
    }

    // chunk wait loop
    const chunkWaitLoopTarget = `          waitCount++;
          if (waitCount === 1 || waitCount % 50 === 0) {
            const reason = videoDecoderLifecycle.decodeQueueSize > 24 ? "decodeQueueSize" : videoEncoderLifecycle.encodeQueueSize > 24 ? "encodeQueueSize" : frameQueue.size() >= frameQueue.capacity ? "frameQueueFull" : "activeFramesMax";
            console.log(
              \`[VME][ENCODE][WAIT] reason=\${reason} decodeQueueSize=\${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=\${videoEncoderLifecycle.encodeQueueSize} frameQueueSize=\${frameQueue.size()} activeFrameCount=\${videoDecoderLifecycle.activeFrameCount}\`
            );
          }`;
    const chunkWaitLoopReplacement = `          const __now = performance.now();
          const __isDebug = typeof globalThis !== "undefined" && Boolean(globalThis.__VME_DEBUG__);
          if (__isDebug || (__now - lastWaitLogTime >= 1000)) {
            lastWaitLogTime = __now;
            const reason = videoDecoderLifecycle.decodeQueueSize > 24 ? "decodeQueueSize" : videoEncoderLifecycle.encodeQueueSize > 24 ? "encodeQueueSize" : frameQueue.size() >= frameQueue.capacity ? "frameQueueFull" : "activeFramesMax";
            console.log(
              \`[VME][ENCODE][WAIT] reason=\${reason} decodeQueueSize=\${videoDecoderLifecycle.decodeQueueSize} encodeQueueSize=\${videoEncoderLifecycle.encodeQueueSize} frameQueueSize=\${frameQueue.size()} activeFrameCount=\${videoDecoderLifecycle.activeFrameCount}\`
            );
          }`;
    if (chunkContent.includes(chunkWaitLoopTarget)) {
      chunkContent = chunkContent.replace(chunkWaitLoopTarget, chunkWaitLoopReplacement);
      chunkPatched++;
    }

    const chunkWaitTickOld = `          await new Promise((r) => setTimeout(r, 1));
        }`;
    const chunkWaitTickNew = `          await backpressureScheduler.tick();
        }`;
    if (chunkContent.includes(chunkWaitTickOld)) {
      chunkContent = chunkContent.replace(chunkWaitTickOld, chunkWaitTickNew);
      chunkPatched++;
      if (!silent) {
        console.log('[VME-PATCH] Applied YELLOW #1 (Y1): MessageChannel backpressure scheduler in dist/chunk-6CFHGSCK.js.');
      }
    }

    const chunkLoopEndOld = `        videoDecoderLifecycle.decode({
          type: timing.isKeyframe ? "key" : "delta",
          timestamp: timing.ptsUs,
          duration: timing.durationUs,
          data: preparedBytes
        });
      }`;
    const chunkLoopEndNew = `        videoDecoderLifecycle.decode({
          type: timing.isKeyframe ? "key" : "delta",
          timestamp: timing.ptsUs,
          duration: timing.durationUs,
          data: preparedBytes
        });
      }
      backpressureScheduler.dispose();`;
    if (chunkContent.includes(chunkLoopEndOld) && !chunkContent.includes('backpressureScheduler.dispose();')) {
      chunkContent = chunkContent.replace(chunkLoopEndOld, chunkLoopEndNew);
      chunkPatched++;
    }

    // chunk AudioSampleReader constructor
    const chunkCtorTarget = `    this.payload = options.payload;
    this.sampleIndex = options.sampleIndex;
  }`;
    const chunkCtorReplacement = `    this.payload = options.payload;
    this.sampleIndex = options.sampleIndex;
    this.batchWindowBytes = options.batchWindowBytes ?? 0;
    this.windowBuffer = null;
    this.windowStartOffset = -1;
    this.windowEndOffset = -1;
  }`;
    if (chunkContent.includes(chunkCtorTarget) && !chunkContent.includes('this.batchWindowBytes =')) {
      chunkContent = chunkContent.replace(chunkCtorTarget, chunkCtorReplacement);
      chunkPatched++;
    }

    // chunk AudioSampleReader readSampleEntry bounded 512 KB sliding window
    const chunkReadTarget = `    const sampleBuffer = await this.payload.readRange(offset, end);
    if (sampleBuffer.byteLength < size) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_SAMPLE_TRUNCATED",
        message: \`Audio sample \${sampleIndex} was truncated: expected \${size} bytes but received \${sampleBuffer.byteLength} bytes from source\`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    return sampleBuffer.byteLength === size ? sampleBuffer : sampleBuffer.subarray(0, size);
  }`;
    const chunkReadReplacement = `    if (this.batchWindowBytes <= 0) {
      const sampleBuffer = await this.payload.readRange(offset, end);
      if (sampleBuffer.byteLength < size) {
        throw new VmeError({
          category: "SOURCE",
          code: "ERR_SAMPLE_TRUNCATED",
          message: \`Audio sample \${sampleIndex} was truncated: expected \${size} bytes but received \${sampleBuffer.byteLength} bytes from source\`,
          isRetryable: false,
          hasFallback: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      return sampleBuffer.byteLength === size ? sampleBuffer : sampleBuffer.subarray(0, size);
    }
    if (this.windowBuffer !== null && offset >= this.windowStartOffset && end <= this.windowEndOffset) {
      const localStart = offset - this.windowStartOffset;
      const localEnd = localStart + size;
      if (localEnd <= this.windowBuffer.byteLength) {
        return this.windowBuffer.subarray(localStart, localEnd);
      }
    }
    let maxKnownBound = Number.MAX_SAFE_INTEGER;
    const payloadSize = this.payload.sizeBytes;
    if (typeof payloadSize === "number" && Number.isSafeInteger(payloadSize) && payloadSize > 0) {
      maxKnownBound = payloadSize;
    } else if (this.sampleIndex?.entries?.length > 0) {
      for (const e of this.sampleIndex.entries) {
        const eEnd = e.offset + e.size;
        if (eEnd > maxKnownBound || maxKnownBound === Number.MAX_SAFE_INTEGER) {
          maxKnownBound = Math.max(maxKnownBound === Number.MAX_SAFE_INTEGER ? 0 : maxKnownBound, eEnd);
        }
      }
    }
    const targetEnd = offset + this.batchWindowBytes;
    const windowEnd = Math.max(end, Math.min(maxKnownBound, targetEnd));
    const windowBuffer = await this.payload.readRange(offset, windowEnd);
    if (windowBuffer.byteLength < size) {
      throw new VmeError({
        category: "SOURCE",
        code: "ERR_SAMPLE_TRUNCATED",
        message: \`Audio sample \${sampleIndex} was truncated: expected \${size} bytes but received \${windowBuffer.byteLength} bytes from source\`,
        isRetryable: false,
        hasFallback: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    this.windowBuffer = windowBuffer;
    this.windowStartOffset = offset;
    this.windowEndOffset = offset + windowBuffer.byteLength;
    return windowBuffer.byteLength === size ? windowBuffer : windowBuffer.subarray(0, size);
  }`;
    if (chunkContent.includes(chunkReadTarget)) {
      chunkContent = chunkContent.replace(chunkReadTarget, chunkReadReplacement);
      chunkPatched++;
    }

    if (chunkPatched > 0) {
      fs.writeFileSync(chunkPath, chunkContent, 'utf8');
      if (!silent) {
        console.log(`[VME-PATCH] Successfully applied ${chunkPatched} patches to media-engine dist/chunk-6CFHGSCK.js.`);
      }
    }
  }

  if (patchedCount > 0) {
    fs.writeFileSync(targetPath, content, 'utf8');
    if (!silent) {
      console.log(`[VME-PATCH] Successfully applied ${patchedCount} patches to media-engine dist/index.js.`);
    }
    return { applied: true, alreadyPatched: false, exists: true, patchedCount };
  } else {
    if (!silent) {
      console.log('[VME-PATCH] @universal-media-engine/media-engine is already fully patched.');
    }
    return { applied: false, alreadyPatched: true, exists: true, patchedCount: 0 };
  }
}

// Auto-run if executed directly via node CLI
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  patchMediaEngine();
}

