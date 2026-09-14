/**
 * Universal Media Engine (VME) - Planning Errors (VME-2L)
 * Explicit, structured error definitions for adaptive quality planning.
 */

import { VmeError } from '../../errors.js';

export class InvalidQualityContractError extends VmeError {
  constructor(message: string, context?: Record<string, unknown>) {
    super({
      category: 'PLANNING',
      code: 'INVALID_QUALITY_CONTRACT',
      message: `Invalid Quality Contract: ${message}`,
      isRetryable: false,
      hasFallback: false,
      ...(context !== undefined ? { context } : {}),
      timestamp: new Date().toISOString(),
    });
    this.name = 'InvalidQualityContractError';
  }
}

export class InsufficientAnalysisError extends VmeError {
  constructor(message: string, context?: Record<string, unknown>) {
    super({
      category: 'ANALYSIS',
      code: 'INSUFFICIENT_ANALYSIS',
      message: `Insufficient Media Analysis: ${message}`,
      isRetryable: false,
      hasFallback: false,
      ...(context !== undefined ? { context } : {}),
      timestamp: new Date().toISOString(),
    });
    this.name = 'InsufficientAnalysisError';
  }
}

export class CandidateGenerationError extends VmeError {
  constructor(message: string, context?: Record<string, unknown>) {
    super({
      category: 'PLANNING',
      code: 'CANDIDATE_GENERATION_FAILED',
      message: `Candidate Generation Failed: ${message}`,
      isRetryable: false,
      hasFallback: false,
      ...(context !== undefined ? { context } : {}),
      timestamp: new Date().toISOString(),
    });
    this.name = 'CandidateGenerationError';
  }
}

export class ReplanLimitExceededError extends VmeError {
  constructor(attemptCount: number, maxAttempts: number, context?: Record<string, unknown>) {
    super({
      category: 'PLANNING',
      code: 'REPLAN_LIMIT_EXCEEDED',
      message: `Replan limit exceeded: Attempt ${attemptCount} reached maximum allowed attempts (${maxAttempts})`,
      isRetryable: false,
      hasFallback: false,
      context: { attemptCount, maxAttempts, ...(context ?? {}) },
      timestamp: new Date().toISOString(),
    });
    this.name = 'ReplanLimitExceededError';
  }
}
