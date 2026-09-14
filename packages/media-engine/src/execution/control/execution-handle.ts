/**
 * Universal Media Engine (VME) - Execution Handle & Capabilities
 * Abstraction for active pipeline execution handles supporting optional pause, resume, and cancel.
 */

import type { MediaOperationId } from '../../id.js';

export interface ExecutionCapabilities {
  readonly canPause: boolean;
  readonly canResume: boolean;
  readonly canCancel: boolean;
}

export interface ExecutionHandle {
  readonly operationId: MediaOperationId;
  readonly capabilities: ExecutionCapabilities;
  pause?(): Promise<void>;
  resume?(): Promise<void>;
  cancel?(reason?: string): Promise<void>;
}
