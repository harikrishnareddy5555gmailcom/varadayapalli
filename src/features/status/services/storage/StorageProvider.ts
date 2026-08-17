export interface StorageProvider {
  uploadFile(file: File, onProgress?: (p: number) => void): Promise<string>;
  deleteFile(url: string): Promise<void>;
}
