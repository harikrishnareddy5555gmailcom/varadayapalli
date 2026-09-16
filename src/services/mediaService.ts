/**
 * mediaService.ts — Phase 1B Media Portability Abstraction
 *
 * This service acts as the thin provider-neutral facade for media operations
 * (upload, delete, URL parsing).
 *
 * Design:
 *   Component / Service
 *          ↓
 *     mediaService
 *          ↓
 *   Current Provider: Cloudinary (via storageService / cloudinaryDeleteService)
 *
 * This allows future provider swaps (e.g. S3, Cloudflare R2, Supabase Storage)
 * to be configured in a single place without altering frontend call sites.
 */

import { uploadFile } from './storageService';
import {
  deleteCloudinaryAsset,
  deleteCloudinaryAssets,
  parseCloudinaryUrl,
} from './cloudinaryDeleteService';

export interface MediaUploadOptions {
  onProgress?: (percent: number, speedInfo?: any) => void;
  signal?: AbortSignal;
  startBytes?: number;
  uploadId?: string;
  diagnosticRunId?: string;
}

export interface ParsedMediaUrl {
  provider: 'cloudinary' | 'supabase' | 'unknown';
  publicId?: string;
  cloudName?: string;
  resourceType?: string;
}

/**
 * Upload a media file (image, video, raw).
 * Currently delegates directly to the existing upload implementation (Cloudinary multi-account).
 *
 * @param file - File to upload
 * @param options - Optional progress callback, cancellation signal, resumption params
 * @returns Public URL of the uploaded asset
 */
export async function uploadMedia(
  file: File,
  options?: MediaUploadOptions
): Promise<string> {
  return uploadFile(
    file,
    options?.onProgress,
    options?.signal,
    options?.startBytes,
    options?.uploadId,
    options?.diagnosticRunId
  );
}

/**
 * Delete a single media asset by URL.
 * Currently delegates to server-side authenticated Cloudinary deletion.
 *
 * @param url - Asset URL to delete
 */
export async function deleteMedia(url: string | null | undefined): Promise<void> {
  if (!url) return;
  return deleteCloudinaryAsset(url);
}

/**
 * Delete multiple media assets in batch by URL array.
 * Currently delegates to server-side authenticated Cloudinary batch deletion.
 *
 * @param urls - Array of asset URLs to delete
 */
export async function deleteMediaBatch(
  urls: (string | null | undefined)[]
): Promise<void> {
  if (!urls || urls.length === 0) return;
  return deleteCloudinaryAssets(urls);
}

/**
 * Parses a media URL and returns provider information along with public ID.
 *
 * @param url - Asset URL
 */
export function parseMediaUrl(url: string | null | undefined): ParsedMediaUrl | null {
  if (!url || typeof url !== 'string') return null;

  if (url.includes('res.cloudinary.com')) {
    const parsed = parseCloudinaryUrl(url);
    if (!parsed) return { provider: 'cloudinary' };
    return {
      provider: 'cloudinary',
      cloudName: parsed.cloudName,
      publicId: parsed.publicId,
      resourceType: parsed.resourceType,
    };
  }

  if (url.includes('supabase.co/storage')) {
    return { provider: 'supabase' };
  }

  return { provider: 'unknown' };
}

/**
 * Helper to identify if a URL is hosted on Cloudinary.
 */
export function isCloudinaryUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.includes('res.cloudinary.com');
}
