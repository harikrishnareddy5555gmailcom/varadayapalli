import { StorageProvider } from './StorageProvider';

export class CloudinaryAdapter implements StorageProvider {
  async uploadFile(file: File, onProgress?: (p: number) => void): Promise<string> {
    console.log(`CloudinaryAdapter: uploading ${file.name}`);
    return '';
  }
  async deleteFile(url: string): Promise<void> {
    console.log(`CloudinaryAdapter: deleting url ${url}`);
  }
}
