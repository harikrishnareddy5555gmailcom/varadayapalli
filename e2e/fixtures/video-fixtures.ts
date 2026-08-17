/**
 * e2e/fixtures/video-fixtures.ts
 *
 * Generates synthetic, deterministic fake-video Blob/File objects for Playwright E2E.
 * These are NOT real video files — they are ArrayBuffers of a fixed size that exercise
 * the file-size and trim-routing logic in the Village upload pipeline.
 *
 * Real video codec testing (WebCodecs / Canvas) requires FFmpeg-generated fixtures.
 * That path is BLOCKED — FFmpeg not available.  This is clearly documented.
 *
 * These stubs CAN test:
 *  - File routing decisions (size thresholds)
 *  - Trim classification logic
 *  - Queue state transitions
 *  - Cancellation paths
 *  - UI state transitions
 */

export function makeVideoBlob(sizeBytes: number, type = "video/mp4"): Blob {
  // Fill with a recognisable sentinel so tests can verify the file identity
  const buf = new ArrayBuffer(sizeBytes);
  const view = new Uint8Array(buf);
  // Pseudo-MP4 header bytes (ftyp box) so MIME detection heuristics work
  view[0] = 0x00; view[1] = 0x00; view[2] = 0x00; view[3] = 0x20; // box size 32
  view[4] = 0x66; view[5] = 0x74; view[6] = 0x79; view[7] = 0x70; // "ftyp"
  view[8] = 0x69; view[9] = 0x73; view[10] = 0x6F; view[11] = 0x6D; // "isom"
  // Fill rest with deterministic pattern
  for (let i = 12; i < sizeBytes; i++) view[i] = i & 0xFF;
  return new Blob([buf], { type });
}

export function makeVideoFile(
  sizeBytes: number,
  name = "test_video.mp4",
  type = "video/mp4"
): File {
  const blob = makeVideoBlob(sizeBytes, type);
  return new File([blob], name, { type });
}

/** Standard fixture set — sizes chosen to exercise routing boundaries. */
export const FIXTURES = {
  /** < 15 MB, low effective bitrate → should bypass VME */
  small_low_bitrate: { size: 5 * 1024 * 1024, name: "small_low_bitrate.mp4" },
  /** > 15 MB → should trigger VME compression path */
  large: { size: 20 * 1024 * 1024, name: "large_video.mp4" },
  /** > 95 MB → safety-net second compression */
  huge: { size: 96 * 1024 * 1024, name: "huge_video.mp4" },
  /** MOV container */
  mov_input: { size: 10 * 1024 * 1024, name: "input_video.mov", type: "video/quicktime" },
} as const;
