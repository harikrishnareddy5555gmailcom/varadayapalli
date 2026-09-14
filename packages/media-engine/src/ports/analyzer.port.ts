/**
 * Universal Media Engine (VME) - Analyzer Port
 * Dependency inversion port interface for media analysis.
 */

import type { MediaAnalysis } from '../analysis.js';
import type { OperationContext } from '../orchestration/context.js';
import type { MediaSource } from '../source.js';

export interface MediaAnalyzerPort {
  analyze(source: MediaSource, context: OperationContext): Promise<MediaAnalysis>;
}
