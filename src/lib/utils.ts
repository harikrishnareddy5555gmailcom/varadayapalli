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
    } catch (e) {}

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
    const base = url.split('?')[0];
    const pathWithJpg = base.replace(/\.[^.]+$/, '.jpg');
    if (pathWithJpg.includes('/f_auto') || pathWithJpg.includes('/q_auto')) {
      return pathWithJpg;
    }
    return pathWithJpg.replace('/video/upload/', `/video/upload/so_auto,w_${width},c_limit,f_auto,q_auto/`);
  }
  return url;
}

