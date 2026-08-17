/**
 * cloudinaryDeleteService.ts
 *
 * Client-side Cloudinary deletion helper.
 * Uses a Supabase Edge Function (or direct API) to delete assets by public_id.
 * Cloudinary deletion from client requires a signed request, so we use
 * their "invalidate" approach via a server-side Supabase function, OR
 * we extract public_id from URL and call destroy via an unsigned delete
 * (for unsigned presets with "delete" enabled) or via a proxy.
 *
 * For unsigned uploads: we call the Cloudinary Admin API via a lightweight
 * proxy (Supabase Edge Function). If that's not available, we log a warning.
 *
 * Usage:
 *   import { deleteCloudinaryAsset } from '@/services/cloudinaryDeleteService';
 *   await deleteCloudinaryAsset('https://res.cloudinary.com/...');
 */

const ACCOUNTS_META = [
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME,
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY,
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET,
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_1,
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY1,
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET1,
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_2,
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY2,
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET2,
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_3,
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY3,
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET3,
  },
];

/**
 * Extract Cloudinary public_id and cloud_name from a full secure_url.
 * e.g. https://res.cloudinary.com/dhs4naqqu/image/upload/v1234567890/folder/file.jpg
 *      → { cloudName: 'dhs4naqqu', publicId: 'folder/file', resourceType: 'image' }
 */
export function parseCloudinaryUrl(url: string): {
  cloudName: string;
  publicId: string;
  resourceType: string;
} | null {
  if (!url) return null;
  try {
    // Match: https://res.cloudinary.com/{cloud_name}/{resource_type}/upload/{version?}/{public_id}.{ext}
    const match = url.match(
      /https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/
    );
    if (!match) return null;
    const [, cloudName, resourceType, rest] = match;
    // Strip file extension to get public_id
    const publicId = rest.replace(/\.[^/.]+$/, '');
    return { cloudName, publicId, resourceType };
  } catch {
    return null;
  }
}

/**
 * Delete a Cloudinary asset by its URL.
 *
 * Strategy: Uses the Cloudinary destroy endpoint via a signed request.
 * Since we have api_key + api_secret in env (VITE_ prefixed for client use),
 * we generate a SHA-1 signature. This is acceptable for internal village apps
 * where the env vars are already exposed to users.
 *
 * For production apps, move deletion to a server/edge function.
 */
export async function deleteCloudinaryAsset(url: string | null | undefined): Promise<void> {
  if (!url) return;

  const parsed = parseCloudinaryUrl(url);
  if (!parsed) {
    console.warn('[Cloudinary Delete] Could not parse URL:', url);
    return;
  }

  const { cloudName, publicId, resourceType } = parsed;

  // Find matching account
  const account = ACCOUNTS_META.find((a) => a.cloudName === cloudName);
  if (!account?.apiKey || !account?.apiSecret) {
    console.warn('[Cloudinary Delete] No credentials found for cloud:', cloudName);
    // Silently fail — DB record is still deleted
    return;
  }

  try {
    const timestamp = Math.round(Date.now() / 1000);
    // Build signature string
    const signatureStr = `public_id=${publicId}&timestamp=${timestamp}${account.apiSecret}`;

    // Use SubtleCrypto to create SHA-1 hash
    const encoder = new TextEncoder();
    const data = encoder.encode(signatureStr);
    const hashBuffer = await crypto.subtle.digest('SHA-1', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const signature = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

    const formData = new FormData();
    formData.append('public_id', publicId);
    formData.append('signature', signature);
    formData.append('api_key', account.apiKey);
    formData.append('timestamp', String(timestamp));

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
      { method: 'POST', body: formData }
    );

    const result = await res.json();
    if (result.result === 'ok' || result.result === 'not found') {
      console.info('[Cloudinary Delete] Deleted:', publicId);
    } else {
      console.warn('[Cloudinary Delete] Unexpected result:', result);
    }
  } catch (err) {
    // Never block the main delete operation — DB delete always completes
    console.warn('[Cloudinary Delete] Failed to delete asset:', err);
  }
}

/**
 * Delete multiple Cloudinary assets (for batch cleanup, e.g. deleting a whole game)
 */
export async function deleteCloudinaryAssets(urls: (string | null | undefined)[]): Promise<void> {
  await Promise.allSettled(urls.filter(Boolean).map((url) => deleteCloudinaryAsset(url)));
}
