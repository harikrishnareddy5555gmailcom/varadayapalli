import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function optimizeCloudinaryUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.includes('res.cloudinary.com')) {
    let trimStart: string | null = null;
    let trimEnd: string | null = null;
    try {
      const urlObj = new URL(url);
      trimStart = urlObj.searchParams.get('trim_start');
      trimEnd = urlObj.searchParams.get('trim_end');
    } catch (e) { }

    if (url.includes('/video/upload/')) {
      if (url.includes('/f_auto') || url.includes('/q_auto')) {
        return url;
      }
      let trans = 'f_auto,q_auto';
      if (trimStart !== null) {
        trans += `,so_${trimStart}`;
      }
      if (trimEnd !== null) {
        trans += `,eo_${trimEnd}`;
      }
      return url.replace('/video/upload/', `/video/upload/${trans}/`);
    }

    if (url.includes('/upload/')) {
      if (url.includes('/f_auto') || url.includes('/q_auto')) {
        return url;
      }
      return url.replace('/upload/', '/upload/f_auto,q_auto/');
    }
  }
  return url;
}

export function getCloudinaryThumbnailUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (!url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) {
    return url || '';
  }
  try {
    const baseUrl = url.split('?')[0];
    return baseUrl
      .replace('/video/upload/', '/video/upload/so_1.0,w_300,c_fill,g_auto/')
      .replace(/\.[^/.]+$/, '.jpg');
  } catch {
    return url;
  }
}

export function getOptimizedImageUrl(url: string | null | undefined, width = 600): string {
  if (!url) return '';
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    if (url.includes('/f_auto') || url.includes('/q_auto')) {
      return url;
    }
    return url.replace('/upload/', `/upload/f_auto,q_auto,w_${width},c_limit/`);
  }
  return url;
}

export function getVideoThumbnailUrl(url: string | null | undefined, width = 500): string {
  if (!url) return '';

  if (url.includes('res.cloudinary.com') && url.includes('/video/upload/')) {
    const [baseUrl, query] = url.split('?');
    const queryString = query ? `?${query}` : '';

    // If it already has offset or format transformations, clean/update width
    if (baseUrl.includes('/so_0') || baseUrl.includes('/so_auto')) {
      return baseUrl.replace(/\/so_(auto|\d+(\.\d+)?)/, `/so_0,w_${width},c_limit,f_jpg,q_auto`) + queryString;
    }

    // Replace video extensions (.mp4, .webm, .mov, .m4v, .ogg, .3gp) with .jpg ONLY at the end of the path
    let posterUrl = baseUrl.replace(/\.(mp4|webm|mov|m4v|ogg|3gp)$/i, '.jpg');

    // If no image extension is present at the end of the path, append .jpg
    if (!/\.(jpg|jpeg|png|webp|gif)$/i.test(posterUrl)) {
      posterUrl = `${posterUrl}.jpg`;
    }

    // Insert Cloudinary video thumbnail transformations:
    // Uses so_0 (offset 0s) and f_jpg (JPEG format) which is supported on ALL Cloudinary tiers (so_auto causes 404s on standard tiers)
    return posterUrl.replace(
      '/video/upload/',
      `/video/upload/so_0,w_${width},c_limit,f_jpg,q_auto/`
    ) + queryString;
  }

  return url;
}

