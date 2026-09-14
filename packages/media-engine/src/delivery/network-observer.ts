/**
 * Universal Media Engine (VME) - Network Condition Observer (V2.2)
 * Framework-independent abstraction for observing network condition signals.
 */

export type NetworkEffectiveType =
  | 'slow-2g'
  | '2g'
  | '3g'
  | '4g'
  | '5g'
  | 'wifi'
  | 'ethernet'
  | 'unknown';

export interface NetworkConditionSnapshot {
  readonly effectiveType: NetworkEffectiveType;
  readonly rttMs?: number | undefined;
  readonly downlinkMbps?: number | undefined;
  readonly isOnline: boolean;
  readonly estimatedThroughputBps: number;
  readonly confidence: number;
}

export type NetworkChangeListener = (snapshot: NetworkConditionSnapshot) => void;

export class NetworkConditionObserver {
  private _effectiveType: NetworkEffectiveType = 'unknown';
  private _rttMs: number | undefined = undefined;
  private _downlinkMbps: number | undefined = undefined;
  private _isOnline = true;
  private readonly _listeners = new Set<NetworkChangeListener>();
  private _isDisposed = false;

  updateCondition(condition: Partial<{
    effectiveType: NetworkEffectiveType;
    rttMs: number | undefined;
    downlinkMbps: number | undefined;
    isOnline: boolean;
  }>): void {
    if (this._isDisposed) {
      return;
    }

    let changed = false;

    if (condition.effectiveType !== undefined && condition.effectiveType !== this._effectiveType) {
      this._effectiveType = condition.effectiveType;
      changed = true;
    }
    if (condition.rttMs !== undefined && condition.rttMs !== this._rttMs) {
      this._rttMs = condition.rttMs;
      changed = true;
    }
    if (condition.downlinkMbps !== undefined && condition.downlinkMbps !== this._downlinkMbps) {
      this._downlinkMbps = condition.downlinkMbps;
      changed = true;
    }
    if (condition.isOnline !== undefined && condition.isOnline !== this._isOnline) {
      this._isOnline = condition.isOnline;
      changed = true;
    }

    if (changed) {
      this.notifyListeners();
    }
  }

  getSnapshot(estimatedThroughputBps = 0, confidence = 0): NetworkConditionSnapshot {
    return {
      effectiveType: this._effectiveType,
      rttMs: this._rttMs,
      downlinkMbps: this._downlinkMbps,
      isOnline: this._isOnline,
      estimatedThroughputBps,
      confidence,
    };
  }

  onNetworkChange(listener: NetworkChangeListener): { unsubscribe: () => void } {
    if (this._isDisposed) {
      return { unsubscribe: () => {} };
    }
    this._listeners.add(listener);
    return {
      unsubscribe: () => {
        this._listeners.delete(listener);
      },
    };
  }

  private notifyListeners(): void {
    const snapshot = this.getSnapshot();
    for (const listener of Array.from(this._listeners)) {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('Error in network change listener:', err);
      }
    }
  }

  dispose(): void {
    this._isDisposed = true;
    this._listeners.clear();
  }
}
