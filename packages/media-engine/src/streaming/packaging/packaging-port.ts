/**
 * Universal Media Engine (VME) - Packaging Port (V2.8)
 * Provider-agnostic SPI contract for media packaging strategies.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type {
  PackagingCapabilities,
  PackagingFormat,
  PackagingRequest,
  PackagingResult,
} from './packaging-types.js';

export interface PackagingStrategy {
  readonly id: string;
  readonly format: PackagingFormat;
  getCapabilities(): PackagingCapabilities;
  package(request: PackagingRequest): Promise<PackagingResult>;
}
