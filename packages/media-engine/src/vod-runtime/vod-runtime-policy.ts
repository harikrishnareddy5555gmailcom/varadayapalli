/**
 * Universal Media Engine (VME) - VOD Runtime Policy (V3.1)
 * Validates and encapsulates runtime configuration parameters.
 * Pure platform-agnostic TypeScript with zero DOM/Browser dependencies.
 */

import type { RuntimePolicy } from './vod-runtime-types.js';

export interface CreateRuntimePolicyOptions {
  readonly maxConcurrentRequests?: number | undefined;
  readonly targetBufferSeconds?: number | undefined;
  readonly minBufferSeconds?: number | undefined;
  readonly maxBufferSeconds?: number | undefined;
  readonly startupMinBufferSeconds?: number | undefined;
  readonly criticalThresholdSeconds?: number | undefined;
  readonly maxPrefetchAheadSeconds?: number | undefined;
  readonly maxRetries?: number | undefined;
  readonly cacheMaxBytes?: number | undefined;
  readonly cacheMaxItems?: number | undefined;
  readonly integrityCheckLevel?: 'STRICT' | 'STANDARD' | undefined;
}

export class VodRuntimePolicy {
  static create(options?: CreateRuntimePolicyOptions): RuntimePolicy {
    const maxConcurrent = options?.maxConcurrentRequests ?? 2;
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 4) {
      throw new Error(
        `Invalid maxConcurrentRequests: ${maxConcurrent}. Must be an integer between 1 and 4.`,
      );
    }

    const targetBuffer = options?.targetBufferSeconds ?? 10.0;
    if (!Number.isFinite(targetBuffer) || targetBuffer <= 0) {
      throw new Error(`Invalid targetBufferSeconds: ${targetBuffer}. Must be a positive finite number.`);
    }

    const minBuffer = options?.minBufferSeconds ?? 2.0;
    if (!Number.isFinite(minBuffer) || minBuffer <= 0 || minBuffer > targetBuffer) {
      throw new Error(
        `Invalid minBufferSeconds: ${minBuffer}. Must be positive and <= targetBufferSeconds (${targetBuffer}).`,
      );
    }

    const maxBuffer = options?.maxBufferSeconds ?? 30.0;
    if (!Number.isFinite(maxBuffer) || maxBuffer < targetBuffer) {
      throw new Error(
        `Invalid maxBufferSeconds: ${maxBuffer}. Must be >= targetBufferSeconds (${targetBuffer}).`,
      );
    }

    const startupMinBuffer = options?.startupMinBufferSeconds ?? 1.0;
    if (!Number.isFinite(startupMinBuffer) || startupMinBuffer <= 0) {
      throw new Error(
        `Invalid startupMinBufferSeconds: ${startupMinBuffer}. Must be a positive finite number.`,
      );
    }

    const criticalThreshold = options?.criticalThresholdSeconds ?? 0.5;
    if (!Number.isFinite(criticalThreshold) || criticalThreshold <= 0 || criticalThreshold >= minBuffer) {
      throw new Error(
        `Invalid criticalThresholdSeconds: ${criticalThreshold}. Must be positive and < minBufferSeconds (${minBuffer}).`,
      );
    }

    const maxPrefetchAhead = options?.maxPrefetchAheadSeconds ?? 20.0;
    if (!Number.isFinite(maxPrefetchAhead) || maxPrefetchAhead < 0) {
      throw new Error(
        `Invalid maxPrefetchAheadSeconds: ${maxPrefetchAhead}. Must be a non-negative finite number.`,
      );
    }

    const maxRetries = options?.maxRetries ?? 3;
    if (!Number.isInteger(maxRetries) || maxRetries < 0) {
      throw new Error(`Invalid maxRetries: ${maxRetries}. Must be a non-negative integer.`);
    }

    const cacheMaxBytes = options?.cacheMaxBytes ?? 50 * 1024 * 1024; // 50 MB
    if (!Number.isInteger(cacheMaxBytes) || cacheMaxBytes <= 0) {
      throw new Error(`Invalid cacheMaxBytes: ${cacheMaxBytes}. Must be a positive integer.`);
    }

    const cacheMaxItems = options?.cacheMaxItems ?? 100;
    if (!Number.isInteger(cacheMaxItems) || cacheMaxItems <= 0) {
      throw new Error(`Invalid cacheMaxItems: ${cacheMaxItems}. Must be a positive integer.`);
    }

    const integrityCheckLevel = options?.integrityCheckLevel ?? 'STRICT';

    return Object.freeze({
      maxConcurrentRequests: maxConcurrent,
      targetBufferSeconds: targetBuffer,
      minBufferSeconds: minBuffer,
      maxBufferSeconds: maxBuffer,
      startupMinBufferSeconds: startupMinBuffer,
      criticalThresholdSeconds: criticalThreshold,
      maxPrefetchAheadSeconds: maxPrefetchAhead,
      maxRetries,
      cacheMaxBytes,
      cacheMaxItems,
      integrityCheckLevel,
    });
  }
}
