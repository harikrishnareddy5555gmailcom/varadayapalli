import { StorageProvider } from './StorageProvider';

export class SupabaseStorageAdapter implements StorageProvider {
  async uploadFile(file: File, onProgress?: (p: number) => void): Promise<string> {
    console.log(`SupabaseStorageAdapter: uploading ${file.name}`);
    return '';
  }
  async deleteFile(url: string): Promise<void> {
    console.log(`SupabaseStorageAdapter: deleting url ${url}`);
  }
}
