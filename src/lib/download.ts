import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { toast } from 'sonner';
import { requestStoragePermission } from '@/lib/mobilePermissions';

const DOWNLOADS_FOLDER = 'Village Connect';
export const APP_RELEASE_FILENAME = 'Varadayapalli Village.apk';

interface DownloadOptions {
  folder?: string;
}

/**
 * Downloads a file from a URL.
 * On native builds, stream it directly to device storage instead of base64-writing it in JS.
 */
export async function downloadFile(url: string, filename?: string, options: DownloadOptions = {}): Promise<void> {
  try {
    const finalFilename = sanitizeFilename(filename ?? getFilenameFromUrl(url) ?? `download-${Date.now()}`);
    const folder = sanitizeFolder(options.folder);

    if (Capacitor.isNativePlatform()) {
      await ensureFilesystemPermissions();
      try {
        await downloadFileMobile(url, finalFilename, folder);
      } catch (error) {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Failed to fetch file: ${response.status}`);
        }
        await saveBlobMobile(await response.blob(), finalFilename, folder);
      }
      return;
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch file: ${response.status}`);
    }

    const blob = await response.blob();
    await downloadBlob(blob, finalFilename);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Download failed');
  }
}

export async function downloadBlob(blob: Blob, filename?: string, options: DownloadOptions = {}): Promise<void> {
  try {
    const finalFilename = sanitizeFilename(
      filename ?? `download-${Date.now()}.${getExtensionFromMimeType(blob.type)}`,
    );
    const folder = sanitizeFolder(options.folder);

    if (Capacitor.isNativePlatform()) {
      await ensureFilesystemPermissions();
      await saveBlobMobile(blob, finalFilename, folder);
      return;
    }

    downloadFileWeb(blob, finalFilename);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Download failed');
  }
}

async function ensureFilesystemPermissions(): Promise<void> {
  await requestStoragePermission({ force: true, quiet: true });
}

async function downloadFileMobile(url: string, filename: string, folder?: string): Promise<void> {
  const directories = [Directory.Documents, Directory.External, Directory.Data];
  let lastError: unknown = null;

  for (const directory of directories) {
    try {
      const path = await getAvailableDownloadPath(filename, folder, directory);
      await Filesystem.downloadFile({
        url,
        path,
        directory,
        recursive: true,
      });

      toast.success(`Saved to ${getDirectoryLabel(directory)}/${path}`);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Mobile download failed');
}

async function saveBlobMobile(blob: Blob, filename: string, folder?: string): Promise<void> {
  const base64Data = await blobToBase64(blob);
  const directories = [Directory.Documents, Directory.External, Directory.Data];
  let lastError: unknown = null;

  for (const directory of directories) {
    try {
      const path = await getAvailableDownloadPath(filename, folder, directory);
      await Filesystem.writeFile({
        path,
        data: base64Data,
        directory,
        recursive: true,
      });

      toast.success(`Saved to ${getDirectoryLabel(directory)}/${path}`);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Mobile file save failed');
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

function buildDownloadPath(filename: string, folder?: string): string {
  return [DOWNLOADS_FOLDER, folder, filename].filter(Boolean).join('/');
}

async function getAvailableDownloadPath(filename: string, folder: string | undefined, directory: Directory): Promise<string> {
  const { baseName, extension } = splitFilename(filename);

  for (let index = 0; index < 1000; index += 1) {
    const candidateName = index === 0 ? filename : `${baseName} (${index + 1})${extension}`;
    const candidatePath = buildDownloadPath(candidateName, folder);
    try {
      await Filesystem.stat({ path: candidatePath, directory });
    } catch {
      return candidatePath;
    }
  }

  return buildDownloadPath(`${baseName}-${Date.now()}${extension}`, folder);
}

function splitFilename(filename: string): { baseName: string; extension: string } {
  const dotIndex = filename.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === filename.length - 1) {
    return { baseName: filename, extension: '' };
  }
  return {
    baseName: filename.slice(0, dotIndex),
    extension: filename.slice(dotIndex),
  };
}

function getDirectoryLabel(directory: Directory): string {
  if (directory === Directory.Documents) return 'Documents';
  if (directory === Directory.External) return 'External storage';
  return 'App files';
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

function sanitizeFolder(folder?: string): string | undefined {
  if (!folder) return undefined;
  const cleaned = folder
    .split(/[\\/]+/)
    .map((part) => sanitizeFilename(part))
    .filter(Boolean)
    .join('/');
  return cleaned || undefined;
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
