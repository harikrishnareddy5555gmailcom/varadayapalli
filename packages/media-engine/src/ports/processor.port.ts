/**
 * Universal Media Engine (VME) - Processor Port
 * Dependency inversion port interface for media processing execution.
 */

import type { OperationContext } from '../orchestration/context.js';
import type { ProcessingPlan } from '../plan.js';
import type { ProcessingResult } from '../result.js';

export interface MediaProcessorPort {
  process(plan: ProcessingPlan, context: OperationContext): Promise<ProcessingResult>;
}
