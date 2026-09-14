/**
 * Universal Media Engine (VME) - Manifest Port (V2.8)
 * Provider-agnostic SPI contract for streaming manifest serializers/generators.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { StreamingManifest } from './manifest-types.js';

export interface ManifestGeneratorPort {
  readonly id: string;
  readonly format: string;
  generate(manifest: StreamingManifest): Promise<string | Uint8Array>;
}
