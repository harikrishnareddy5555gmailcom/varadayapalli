import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { toast } from 'sonner';

const DOWNLOADS_FOLDER = 'Village Connect';

/**
 * Downloads a file from a URL.
 * On native builds, stream it directly to device storage instead of base64-writing it in JS.
 */
export async function downloadFile(url: string, filename?: string): Promise<void> {
  try {
    const finalFilename = sanitizeFilename(filename ?? getFilenameFromUrl(url) ?? `download-${Date.now()}`);

    if (Capacitor.isNativePlatform()) {
      await ensureFilesystemPermissions();
      await downloadFileMobile(url, finalFilename);
      return;
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch file: ${response.status}`);
    }

    const blob = await response.blob();
    await downloadBlob(blob, finalFilename);
  } catch (error) {
    console.error('Download failed:', error);
    toast.error(error instanceof Error ? error.message : 'Download failed');
  }
}

export async function downloadBlob(blob: Blob, filename?: string): Promise<void> {
  try {
    const finalFilename = sanitizeFilename(
      filename ?? `download-${Date.now()}.${getExtensionFromMimeType(blob.type)}`,
    );

    if (Capacitor.isNativePlatform()) {
      await ensureFilesystemPermissions();
      await saveBlobMobile(blob, finalFilename);
      return;
    }

    downloadFileWeb(blob, finalFilename);
  } catch (error) {
    console.error('Download failed:', error);
    toast.error(error instanceof Error ? error.message : 'Download failed');
  }
}

async function ensureFilesystemPermissions(): Promise<void> {
  try {
    const permissions = await Filesystem.checkPermissions();
    if (permissions.publicStorage === 'granted') {
      return;
    }

    const request = await Filesystem.requestPermissions();
    if (request.publicStorage !== 'granted') {
      throw new Error('Storage permission denied');
    }
  } catch (error) {
    console.warn('Filesystem permission request failed:', error);
    throw new Error('Storage permission required to download files');
  }
}

async function downloadFileMobile(url: string, filename: string): Promise<void> {
  const path = buildDownloadPath(filename);

  await Filesystem.downloadFile({
    url,
    path,
    directory: Directory.Documents,
    recursive: true,
  });

  toast.success(`Saved to Documents/${DOWNLOADS_FOLDER}/${filename}`);
}

async function saveBlobMobile(blob: Blob, filename: string): Promise<void> {
  const path = buildDownloadPath(filename);
  const base64Data = await blobToBase64(blob);

  await Filesystem.writeFile({
    path,
    data: base64Data,
    directory: Directory.Documents,
    recursive: true,
  });

  toast.success(`Saved to Documents/${DOWNLOADS_FOLDER}/${filename}`);
}

function downloadFileWeb(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function buildDownloadPath(filename: string): string {
  return `${DOWNLOADS_FOLDER}/${filename}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function getFilenameFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const pathname = decodeURIComponent(parsed.pathname);
    const lastSegment = pathname.split('/').filter(Boolean).pop();
    if (!lastSegment) return null;
    return lastSegment;
  } catch {
    return null;
  }
}

function sanitizeFilename(filename: string): string {
  const cleaned = filename
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return `download-${Date.now()}`;
  }

  return cleaned;
}

function getExtensionFromMimeType(mimeType: string): string {
  const mimeToExt: Record<string, string> = {
    'application/pdf': 'pdf',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    'application/zip': 'zip',
    'image/gif': 'gif',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/svg+xml': 'svg',
    'image/webp': 'webp',
    'text/csv': 'csv',
    'text/plain': 'txt',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
  };

  return mimeToExt[mimeType] || 'file';
}
