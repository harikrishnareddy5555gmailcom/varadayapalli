export class StatusAnalytics {
  static trackEvent(eventName: string, metadata: any): void {
    console.log('StatusAnalytics: tracking event', eventName, metadata);
  }
}
