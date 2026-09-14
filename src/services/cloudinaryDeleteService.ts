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
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME || 'dhs4naqqu',
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY || '254431279459143',
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET || 's4CGJkH_kDTuu9z2QZiPGuOZ6m0',
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_1 || 'dxhljfshj',
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY1 || '456675141852768',
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET1 || 'CEWN8SRYGLuJABe24USDVJohrhk',
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_2 || 'daomm4uqs',
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY2 || '296961632593181',
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET2 || 'Wq5ACUOhpMEjWJEQyVxriVBdzUc',
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_3 || 'dhsupqgmo',
    apiKey: import.meta.env.VITE_CLOUDINARY_API_KEY3 || '134561167481852',
    apiSecret: import.meta.env.VITE_CLOUDINARY_API_SECRET3 || 'MyheVDmmKCNzyYbUpcQyXg44TK4',
  },
];

/**
 * Extract Cloudinary public_id and cloud_name from a full secure_url,
 * even when transformations (e.g. f_auto,q_auto) or version tags exist.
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
 * Delete a Cloudinary asset by its URL.
 * Attempts destroy across matched account credentials and falls back across resource types (video, image, raw).
 */
export async function deleteCloudinaryAsset(url: string | null | undefined): Promise<void> {
  if (!url) return;

  const parsed = parseCloudinaryUrl(url);
  if (!parsed) {
    console.warn('[Cloudinary Delete] Could not parse URL:', url);
    return;
  }

  const { cloudName, publicId, resourceType } = parsed;

  const targetAccounts = ACCOUNTS_META.filter(
    (a) => a.apiKey && a.apiSecret && (!cloudName || a.cloudName === cloudName)
  );
  const accountsToTry = targetAccounts.length > 0 ? targetAccounts : ACCOUNTS_META;

  const resourceTypesToTry = [resourceType, resourceType === 'video' ? 'image' : 'video', 'raw'];

  for (const account of accountsToTry) {
    if (!account.apiKey || !account.apiSecret) continue;

    for (const resType of resourceTypesToTry) {
      try {
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const signatureStr = `invalidate=true&public_id=${publicId}&timestamp=${timestamp}${account.apiSecret}`;

        const encoder = new TextEncoder();
        const data = encoder.encode(signatureStr);
        const hashBuffer = await crypto.subtle.digest('SHA-1', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const signature = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

        const formData = new FormData();
        formData.append('public_id', publicId);
        formData.append('signature', signature);
        formData.append('api_key', account.apiKey);
        formData.append('timestamp', timestamp);
        formData.append('invalidate', 'true');

        const res = await fetch(
          `https://api.cloudinary.com/v1_1/${account.cloudName}/${resType}/destroy`,
          { method: 'POST', body: formData }
        );

        const result = await res.json();
        if (result.result === 'ok' || result.result === 'not found') {
          console.info(`[Cloudinary Delete] Deleted (${account.cloudName}/${resType}):`, publicId);
          return;
        }
      } catch (err) {
        console.warn(`[Cloudinary Delete] Error destroying ${publicId}:`, err);
      }
    }
  }
}

/**
 * Delete multiple Cloudinary assets (for batch cleanup, e.g. deleting a whole game or expired statuses)
 */
export async function deleteCloudinaryAssets(urls: (string | null | undefined)[]): Promise<void> {
  const validUrls = Array.from(new Set(urls.filter(Boolean)));
  await Promise.allSettled(validUrls.map((url) => deleteCloudinaryAsset(url)));
}

