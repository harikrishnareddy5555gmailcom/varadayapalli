import { StorageProvider } from './StorageProvider';

export class CloudflareR2Adapter implements StorageProvider {
  async uploadFile(file: File, onProgress?: (p: number) => void): Promise<string> {
    console.log(`CloudflareR2Adapter: uploading ${file.name}`);
    return '';
  }
  async deleteFile(url: string): Promise<void> {
    console.log(`CloudflareR2Adapter: deleting url ${url}`);
  }
}
