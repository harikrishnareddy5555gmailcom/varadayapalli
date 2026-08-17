export class StatusUploadManager {
  static async uploadFile(file: File): Promise<string> {
    console.log(`StatusUploadManager: uploading file ${file.name}`);
    return '';
  }
}
