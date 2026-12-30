#!/usr/bin/env node
/**
 * scripts/generate-test-fixtures.mjs
 *
 * Generates deterministic REAL video fixtures for VME 1.1 real-media testing.
 * Uses FFmpeg to produce actual encoded video bitstreams.
 *
 * Each fixture uses:
 *   - lavfi testsrc2 video source (deterministic colour bars / geometry)
 *   - sine audio at 440 Hz
 *   - libx264 video codec / aac audio
 *   - Smallest keyframe interval that allows clean seeking
 *
 * Run: node scripts/generate-test-fixtures.mjs
 * Idempotent: skips existing files unless --force is passed.
 */

import { execSync, spawnSync } from "child_process";
import { existsSync, mkdirSync, statSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const OUT_DIR = join(ROOT, "e2e", "fixtures", "media");

const FORCE = process.argv.includes("--force");

function mb(bytes) { return (bytes / 1024 / 1024).toFixed(2) + " MB"; }

function ffmpeg(args, label) {
  console.log(`\n[ffmpeg] ${label}`);
  const result = spawnSync("ffmpeg", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.status !== 0) {
    console.error(`  ERROR: ${result.stderr?.slice(-500)}`);
    return false;
  }
  return true;
}

function generate(outFile, ffmpegArgs, label) {
  const fullPath = join(OUT_DIR, outFile);
  if (!FORCE && existsSync(fullPath)) {
    const size = statSync(fullPath).size;
    console.log(`  SKIP (exists ${mb(size)}): ${outFile}`);
    return fullPath;
  }
  const success = ffmpeg(["-y", ...ffmpegArgs, fullPath], label);
  if (success && existsSync(fullPath)) {
    const size = statSync(fullPath).size;
    console.log(`  OK ${mb(size)}: ${outFile}`);
    return fullPath;
  }
  console.error(`  FAILED: ${outFile}`);
  return null;
}

/** Common audio: 440 Hz sine wave */
const AUDIO_SRC = ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000"];

/** Encode options shared across fixtures */
function video(w, h, dur, crf = 23, bitrate = null, fps = 30) {
  const vf = `scale=${w}:${h},fps=${fps}`;
  const base = [
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=${fps}`,
    ...AUDIO_SRC,
    "-t", String(dur),
    "-vf", vf,
    "-c:v", "libx264", "-preset", "ultrafast",
    "-crf", String(crf),
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    "-g", "30", // 1-second keyframe interval for clean seeking
  ];
  if (bitrate) base.push("-b:v", bitrate);
  return base;
}

function videoMov(w, h, dur, crf = 23) {
  return [
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=30`,
    ...AUDIO_SRC,
    "-t", String(dur),
    "-vf", `scale=${w}:${h}`,
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", String(crf),
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    "-g", "30",
  ];
}

function videoNoAudio(w, h, dur, crf = 23, fps = 30) {
  return [
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=${fps}`,
    "-t", String(dur),
    "-vf", `scale=${w}:${h},fps=${fps}`,
    "-c:v", "libx264", "-preset", "ultrafast",
    "-crf", String(crf),
    "-an",
    "-movflags", "+faststart",
    "-g", "30",
  ];
}

function videoAudioDrift(w, h, videoDur, audioDur, crf = 23, fps = 30) {
  return [
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=${fps}`,
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
    "-filter_complex", `[0:v]trim=duration=${videoDur},scale=${w}:${h},fps=${fps}[v];[1:a]atrim=duration=${audioDur}[a]`,
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", String(crf),
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    "-g", "30",
  ];
}

mkdirSync(OUT_DIR, { recursive: true });

console.log("=== VME 1.1 Real-Media Fixture Generator ===");
console.log(`Output: ${OUT_DIR}`);
console.log(`Force: ${FORCE}`);

const FIXTURES = [
  // A: 720p landscape
  { file: "landscape_720p.mp4",   args: video(1280, 720,  15, 23),       label: "A: 720p landscape 15s" },
  // B: 1080p landscape
  { file: "landscape_1080p.mp4",  args: video(1920, 1080, 15, 23),       label: "B: 1080p landscape 15s" },
  // C: 720p portrait  (swap w/h, rotate metadata)
  { file: "portrait_720p.mp4",    args: video(720, 1280,  15, 23),       label: "C: 720p portrait 15s" },
  // D: 1080p portrait
  { file: "portrait_1080p.mp4",   args: video(1080, 1920, 15, 23),       label: "D: 1080p portrait 15s" },
  // E: square 1080
  { file: "square_1080.mp4",      args: video(1080, 1080, 15, 23),       label: "E: square 1080 15s" },
  // F: 4K landscape  (crf=28 for smaller file)
  { file: "landscape_4k.mp4",     args: video(3840, 2160, 10, 28),       label: "F: 4K landscape 10s" },
  // G: 4K portrait
  { file: "portrait_4k.mp4",      args: video(2160, 3840, 10, 28),       label: "G: 4K portrait 10s" },
  // H: 10 MB low bitrate (force ~1.3 Mbps → ~10 MB for 60s)
  { file: "low_bitrate_10mb.mp4", args: video(1280, 720,  60, 28, "1200k"), label: "H: 60s low-bitrate ~10MB" },
  // I: 10 MB high bitrate (force ~8 Mbps → ~10 MB for 10s)
  { file: "high_bitrate_10mb.mp4",args: video(1920, 1080, 10, 18, "8000k"), label: "I: 10s high-bitrate ~10MB" },
  // J: 30s
  { file: "duration_30s.mp4",     args: video(1280, 720,  30, 23),       label: "J: 30s landscape" },
  // K: 60s
  { file: "duration_60s.mp4",     args: video(1280, 720,  60, 23),       label: "K: 60s landscape" },
  // L: 120s
  { file: "duration_120s.mp4",    args: video(1280, 720,  120, 23),      label: "L: 120s landscape" },
  // M: 5 minutes
  { file: "duration_5min.mp4",    args: video(1280, 720,  300, 25),      label: "M: 5-minute landscape" },
  // N: 10 minutes
  { file: "duration_10min.mp4",   args: video(1280, 720,  600, 26),      label: "N: 10-minute landscape" },
  // O: 60s for trimming
  { file: "trim_source_60s.mp4",  args: video(1280, 720,  60, 23),       label: "O: 60s trim source" },
  // P: MOV input
  { file: "input_mov.mov",        args: videoMov(1280, 720, 15, 23),     label: "P: MOV container 15s" },
  // Q: 60 FPS input
  { file: "video_60fps.mp4",      args: video(1920, 1080, 10, 23, null, 60), label: "Q: 60 FPS 1080p 10s" },
  // R: No Audio
  { file: "no_audio.mp4",         args: videoNoAudio(1280, 720, 10, 23), label: "R: No audio 720p 10s" },
  // S: Audio tail drift (+612ms)
  { file: "audio_drift_612ms.mp4", args: videoAudioDrift(1280, 720, 10.0, 10.612, 23), label: "S: Audio tail drift +612ms" },
];

const results = [];
for (const f of FIXTURES) {
  const start = Date.now();
  const path = generate(f.file, f.args, f.label);
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  if (path && existsSync(path)) {
    const size = statSync(path).size;
    results.push({ file: f.file, size, elapsed, ok: true });
  } else {
    results.push({ file: f.file, ok: false });
  }
}

console.log("\n=== Fixture Summary ===");
let allOk = true;
for (const r of results) {
  if (r.ok) {
    console.log(`  ✓ ${r.file.padEnd(30)} ${mb(r.size).padStart(10)}  (${r.elapsed}s)`);
  } else {
    console.log(`  ✗ ${r.file} — FAILED`);
    allOk = false;
  }
}

console.log(`\n${allOk ? "✅ All fixtures generated." : "⚠️  Some fixtures failed — check FFmpeg output above."}`);
console.log(`Fixture directory: ${OUT_DIR}`);
