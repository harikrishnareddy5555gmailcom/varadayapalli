/**
 * Universal Media Engine (VME) - Browser Network Observer (V2.2)
 * Concrete browser adapter bridging Navigator.connection and window events into NetworkConditionObserver.
 */

import { NetworkConditionObserver, type NetworkEffectiveType } from '../../../delivery/network-observer.js';

export class BrowserNetworkObserver extends NetworkConditionObserver {
  private _boundOnlineListener: (() => void) | null = null;
  private _boundOfflineListener: (() => void) | null = null;
  private _boundConnectionListener: (() => void) | null = null;
  private _connectionObj: any = null;

  constructor() {
    super();
    this.initBrowserListeners();
  }

  private initBrowserListeners(): void {
    if (typeof window === 'undefined') {
      return;
    }

    this._boundOnlineListener = () => {
      this.updateCondition({ isOnline: true });
    };

    this._boundOfflineListener = () => {
      this.updateCondition({ isOnline: false });
    };

    window.addEventListener('online', this._boundOnlineListener);
    window.addEventListener('offline', this._boundOfflineListener);

    // Network Information API (optional browser feature)
    if (typeof navigator !== 'undefined' && 'connection' in navigator) {
      this._connectionObj = (navigator as any).connection;
      if (this._connectionObj) {
        this.syncFromConnectionObj();

        this._boundConnectionListener = () => {
          this.syncFromConnectionObj();
        };

        if (typeof this._connectionObj.addEventListener === 'function') {
          this._connectionObj.addEventListener('change', this._boundConnectionListener);
        }
      }
    }
  }

  private syncFromConnectionObj(): void {
    if (!this._connectionObj) {
      return;
    }

    const rawType = this._connectionObj.effectiveType as string | undefined;
    let effectiveType: NetworkEffectiveType = 'unknown';

    if (rawType === 'slow-2g' || rawType === '2g' || rawType === '3g' || rawType === '4g') {
      effectiveType = rawType;
    }

    const rtt = typeof this._connectionObj.rtt === 'number' ? this._connectionObj.rtt : undefined;
    const downlink = typeof this._connectionObj.downlink === 'number' ? this._connectionObj.downlink : undefined;

    this.updateCondition({
      effectiveType,
      rttMs: rtt,
      downlinkMbps: downlink,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    });
  }

  override dispose(): void {
    if (typeof window !== 'undefined') {
      if (this._boundOnlineListener) {
        window.removeEventListener('online', this._boundOnlineListener);
      }
      if (this._boundOfflineListener) {
        window.removeEventListener('offline', this._boundOfflineListener);
      }
    }

    if (this._connectionObj && this._boundConnectionListener && typeof this._connectionObj.removeEventListener === 'function') {
      this._connectionObj.removeEventListener('change', this._boundConnectionListener);
    }

    this._boundOnlineListener = null;
    this._boundOfflineListener = null;
    this._boundConnectionListener = null;
    this._connectionObj = null;

    super.dispose();
  }
}
