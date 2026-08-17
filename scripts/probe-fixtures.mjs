#!/usr/bin/env node
/**
 * scripts/probe-fixtures.mjs
 *
 * Uses ffprobe to record exact metadata for every generated fixture.
 * Output goes to e2e/fixtures/fixture-metadata.json.
 *
 * Run AFTER generate-test-fixtures.mjs.
 */

import { spawnSync } from "child_process";
import { existsSync, writeFileSync, readdirSync, statSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const MEDIA_DIR = join(ROOT, "e2e", "fixtures", "media");
const OUT_JSON = join(ROOT, "e2e", "fixtures", "fixture-metadata.json");

function ffprobe(filePath) {
  const result = spawnSync("ffprobe", [
    "-v", "quiet",
    "-print_format", "json",
    "-show_streams",
    "-show_format",
    filePath
  ], { encoding: "utf8" });

  if (result.status !== 0) return null;
  try {
    return JSON.parse(result.stdout);
  } catch { return null; }
}

function probeFile(filePath) {
  const info = ffprobe(filePath);
  if (!info) return { error: "ffprobe failed" };

  const stat = statSync(filePath);
  const videoStream = info.streams?.find(s => s.codec_type === "video");
  const audioStream = info.streams?.find(s => s.codec_type === "audio");
  const fmt = info.format;

  const duration = parseFloat(fmt?.duration ?? videoStream?.duration ?? "0");
  const fileSizeBytes = stat.size;
  const bitrateBps = fmt?.bit_rate ? parseInt(fmt.bit_rate) : 
    (duration > 0 ? Math.round((fileSizeBytes * 8) / duration) : 0);

  return {
    fileSizeBytes,
    fileSizeMB: parseFloat((fileSizeBytes / 1024 / 1024).toFixed(3)),
    durationSeconds: parseFloat(duration.toFixed(3)),
    width: videoStream?.width ?? null,
    height: videoStream?.height ?? null,
    videoCodec: videoStream?.codec_name ?? null,
    audioCodec: audioStream?.codec_name ?? null,
    bitrateBps,
    bitrateMbps: parseFloat((bitrateBps / 1_000_000).toFixed(3)),
    fps: videoStream?.r_frame_rate ?? null,
    container: fmt?.format_name ?? null,
    pixelFormat: videoStream?.pix_fmt ?? null,
  };
}

if (!existsSync(MEDIA_DIR)) {
  console.error(`Media directory not found: ${MEDIA_DIR}`);
  console.error("Run: node scripts/generate-test-fixtures.mjs first");
  process.exit(1);
}

const files = readdirSync(MEDIA_DIR).filter(f => 
  f.endsWith(".mp4") || f.endsWith(".mov") || f.endsWith(".webm")
);

console.log(`Probing ${files.length} fixtures in ${MEDIA_DIR}...\n`);

const metadata = {};
for (const file of files.sort()) {
  const fullPath = join(MEDIA_DIR, file);
  const info = probeFile(fullPath);
  metadata[file] = info;

  if (info.error) {
    console.log(`  ✗ ${file}: ${info.error}`);
  } else {
    console.log(`  ✓ ${file}: ${info.width}x${info.height} ${info.durationSeconds.toFixed(1)}s ${info.fileSizeMB}MB ${info.bitrateMbps}Mbps`);
  }
}

writeFileSync(OUT_JSON, JSON.stringify(metadata, null, 2));
console.log(`\nMetadata written to: ${OUT_JSON}`);
