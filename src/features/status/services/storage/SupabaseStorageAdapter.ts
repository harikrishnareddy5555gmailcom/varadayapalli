import { StorageProvider } from './StorageProvider';

export class SupabaseStorageAdapter implements StorageProvider {
  async uploadFile(_file: File, _onProgress?: (p: number) => void): Promise<string> {
    return '';
  }
  async deleteFile(_url: string): Promise<void> {
    // Adapter placeholder
  }
}
