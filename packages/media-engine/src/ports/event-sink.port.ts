/**
 * Universal Media Engine (VME) - Event Sink Port
 * Dependency inversion port interface for receiving lifecycle events.
 */

import type { VmeEvent } from '../events.js';

export interface VmeEventSink {
  emit(event: VmeEvent): Promise<void> | void;
}
