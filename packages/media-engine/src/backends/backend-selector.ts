/**
 * Universal Media Engine (VME) - BackendSelector
 * Deterministic capability-aware backend selector.
 * Prioritizes off-main-thread (Worker) execution and hardware acceleration with seamless fallback.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { ProcessingPlan } from '../plan.js';
import type { MediaRuntime } from '../runtime/media-runtime.js';
import { BackendRegistry } from './backend-registry.js';
import type { BackendCapabilities, MediaProcessingBackend } from './processing-backend.js';

export interface BackendEvaluationRecord {
  readonly backendId: string;
  readonly isEligible: boolean;
  readonly rejectionReason?: string | undefined;
  readonly capabilities: BackendCapabilities;
}

export interface BackendSelectionDecision {
  readonly selectedBackend: MediaProcessingBackend;
  readonly fallbackBackends: readonly MediaProcessingBackend[];
  readonly rationale: string;
  readonly capabilities: BackendCapabilities;
  readonly evaluationLog: readonly BackendEvaluationRecord[];
}

export interface BackendSelector {
  selectBackend(
    plan: ProcessingPlan,
    source: MediaAnalysis,
    runtime?: MediaRuntime,
  ): Promise<BackendSelectionDecision | undefined>;
}

export interface DefaultBackendSelectorOptions {
  readonly registry?: BackendRegistry | undefined;
}

export class DefaultBackendSelector implements BackendSelector {
  private readonly registry: BackendRegistry;

  constructor(options?: DefaultBackendSelectorOptions) {
    this.registry = options?.registry ?? new BackendRegistry();
  }

  async selectBackend(
    plan: ProcessingPlan,
    source: MediaAnalysis,
    runtime?: MediaRuntime,
  ): Promise<BackendSelectionDecision | undefined> {
    const backends = this.registry.list();
    const evaluationLog: BackendEvaluationRecord[] = [];
    const eligibleBackends: { backend: MediaProcessingBackend; capabilities: BackendCapabilities }[] = [];

    for (const backend of backends) {
      const capabilities = await backend.queryCapabilities(runtime);
      const isSupported = await backend.supportsPlan(plan, source, runtime);

      if (isSupported) {
        eligibleBackends.push({ backend, capabilities });
        evaluationLog.push({
          backendId: backend.id,
          isEligible: true,
          capabilities,
        });
      } else {
        evaluationLog.push({
          backendId: backend.id,
          isEligible: false,
          rejectionReason: 'Backend does not support requested processing plan or container',
          capabilities,
        });
      }
    }

    if (eligibleBackends.length === 0) {
      return undefined;
    }

    // Deterministic ranking:
    // 1. Off-main-thread (Worker) backend prioritized for UI responsiveness
    // 2. Hardware acceleration prioritized for throughput
    // 3. Registered order
    eligibleBackends.sort((a, b) => {
      if (a.capabilities.runsOffMainThread && !b.capabilities.runsOffMainThread) return -1;
      if (!a.capabilities.runsOffMainThread && b.capabilities.runsOffMainThread) return 1;
      if (a.capabilities.isHardwareAccelerated && !b.capabilities.isHardwareAccelerated) return -1;
      if (!a.capabilities.isHardwareAccelerated && b.capabilities.isHardwareAccelerated) return 1;
      return 0;
    });

    const primary = eligibleBackends[0]!;
    const fallbacks = eligibleBackends.slice(1).map((e) => e.backend);

    return {
      selectedBackend: primary.backend,
      fallbackBackends: fallbacks,
      rationale: `Selected '${primary.backend.name}' based on capability match, priority ranking (off-main-thread / hardware acceleration), and plan compatibility.`,
      capabilities: primary.capabilities,
      evaluationLog,
    };
  }
}
