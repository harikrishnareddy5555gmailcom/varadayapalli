export class StatusCacheService {
  static async getCache(key: string): Promise<any> {
    return null;
  }
  static async setCache(key: string, value: any): Promise<void> {
    console.log('StatusCacheService: caching data for key', key);
  }
}
