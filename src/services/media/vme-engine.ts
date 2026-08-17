/**
 * vme-engine.ts
 *
 * Isolated wrapper around the published @universal-media-engine/media-engine package.
 *
 * THIS FILE IS A DEVELOPMENT INTEGRATION WRAPPER.
 * It does NOT replace or modify the existing Village video compression system.
 * The existing compressVideoSilent() pipeline in videoProcessor.ts continues to work
 * exactly as before.
 *
 * Usage:
 *   import { createVmeEngine } from '@/services/media/vme-engine';
 *   const engine = createVmeEngine();
 */

import { MediaEngine } from '@universal-media-engine/media-engine';

export type { MediaEngine };

/**
 * Creates a new MediaEngine instance pre-configured with all default browser
 * adapters (BrowserMediaAnalyzer, ProcessingPlanner, MediaProcessor, MediaValidator).
 *
 * The engine is stateless and safe to construct multiple times.
 * It does NOT automatically start processing — all operations require an explicit call.
 */
export function createVmeEngine(): MediaEngine {
  return MediaEngine.createDefaultBrowserEngine();
}
