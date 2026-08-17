import { extractVideoThumbnail, extractVideoThumbnailFile } from "@/services/videoProcessor";

export class StatusThumbnailGenerator {
  static async generateThumbnail(file: File, timeInSeconds: number = 1): Promise<string> {
    if (!file.type.startsWith('video/')) {
      return '';
    }
    try {
      return await extractVideoThumbnail(file, timeInSeconds);
    } catch {
      return '';
    }
  }

  static async generateThumbnailFile(file: File, timeInSeconds: number = 1): Promise<File | null> {
    if (!file.type.startsWith('video/')) {
      return null;
    }
    try {
      return await extractVideoThumbnailFile(file, timeInSeconds);
    } catch {
      return null;
    }
  }
}
