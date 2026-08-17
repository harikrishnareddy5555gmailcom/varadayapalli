export class StatusRealtimeService {
  static subscribeToUpdates(villageId: string, onUpdate: () => void): () => void {
    console.log(`StatusRealtimeService: subscribing for village ${villageId}`);
    return () => console.log('StatusRealtimeService: unsubscribed');
  }
}
