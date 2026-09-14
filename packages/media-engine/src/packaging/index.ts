/**
 * Universal Media Engine (VME) - VOD Packaging & Manifest Generation (V2.9)
 * Provider-neutral VOD packaging, boundary policy, initialization extraction,
 * HLS VOD playlist generation, DASH MPD generation, and structural validation.
 */

// Domain & Planning
export * from './packaging-plan.js';
export * from './packaging-result.js';
export * from './segment-boundary-policy.js';
export * from './initialization-builder.js';
export * from './segmenter.js';
export * from './representation-packager.js';
export * from './vod-packager.js';

// Manifest Generators
export * from './manifest/hls-vod-manifest.js';
export * from './manifest/dash-vod-manifest.js';
export * from './manifest/manifest-serializer.js';

// Validators
export * from './validators/packaging-validator.js';
export * from './validators/segment-output-validator.js';
export * from './validators/manifest-validator.js';

// Registry
export * from './registry/packaging-provider-registry.js';
