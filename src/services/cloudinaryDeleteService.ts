/**
 * cloudinaryDeleteService.ts
 *
 * Client-side Cloudinary deletion helper — Phase 1A Security Fix.
 *
 * SECURITY: No Cloudinary API secrets are held or used in this file.
 * All signed deletion requests are performed server-side via the
 * `cloudinary-delete` Supabase Edge Function, which validates the caller's
 * JWT before calling the Cloudinary Admin API.
 *
 * Usage:
 *   import { deleteCloudinaryAsset } from '@/services/cloudinaryDeleteService';
 *   await deleteCloudinaryAsset('https://res.cloudinary.com/...');
 */

import { supabase } from '@/integrations/supabase/client';

/**
 * Extract Cloudinary public_id and cloud_name from a full secure_url,
 * even when transformations (e.g. f_auto,q_auto) or version tags exist.
 *
 * This function is safe — it performs no network requests and uses no secrets.
 */
export function parseCloudinaryUrl(url: string): {
  cloudName: string;
  publicId: string;
  resourceType: string;
} | null {
  if (!url || typeof url !== 'string' || !url.includes('res.cloudinary.com')) return null;
  try {
    const cleanUrl = url.split('?')[0];
    const match = cleanUrl.match(
      /https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video|raw)\/upload\/(?:[a-zA-Z0-9_,=]+\/)*(?:v\d+\/)?(.+?)(?:\.[^.]+)?$/
    );
    if (!match) return null;
    const [, cloudName, resourceType, publicId] = match;
    return { cloudName, publicId, resourceType };
  } catch {
    return null;
  }
}

/**
 * Delete a single Cloudinary asset by its URL.
 *
 * Calls the server-side `cloudinary-delete` Edge Function which performs
 * the signed Cloudinary Admin API request. The browser never sees or
 * computes any Cloudinary API secret.
 *
 * If the URL is not a Cloudinary URL, or if the user is not logged in,
 * the call is silently skipped (matches previous no-op behavior on failure).
 */
export async function deleteCloudinaryAsset(url: string | null | undefined): Promise<void> {
  if (!url || !url.includes('res.cloudinary.com')) return;

  try {
    const { error } = await supabase.functions.invoke('cloudinary-delete', {
      body: { urls: [url] },
    });

    if (error) {
      console.warn('[Cloudinary Delete] Edge function error:', error.message);
    }
  } catch (err) {
    // Non-blocking: log and continue — media cleanup must never interrupt UX
    console.warn('[Cloudinary Delete] Failed to invoke edge function:', err);
  }
}

/**
 * Delete multiple Cloudinary assets (for batch cleanup, e.g. deleting a game
 * or a post with multiple images).
 *
 * All URLs are sent in a single Edge Function call to minimise round-trips.
 */
export async function deleteCloudinaryAssets(urls: (string | null | undefined)[]): Promise<void> {
  const validUrls = Array.from(
    new Set(urls.filter((u): u is string => typeof u === 'string' && u.includes('res.cloudinary.com')))
  );

  if (validUrls.length === 0) return;

  try {
    const { error } = await supabase.functions.invoke('cloudinary-delete', {
      body: { urls: validUrls },
    });

    if (error) {
      console.warn('[Cloudinary Delete] Batch edge function error:', error.message);
    }
  } catch (err) {
    console.warn('[Cloudinary Delete] Batch failed to invoke edge function:', err);
  }
}
