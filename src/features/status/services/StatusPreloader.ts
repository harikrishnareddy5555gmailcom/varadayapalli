/**
 * StatusPreloader.ts
 *
 * Preloads upcoming story image and video media files into memory/browser cache
 * for zero-flicker instant transitions between status updates.
 * Includes explicit hardware video decoder cleanup to prevent memory leaks across devices.
 */

const imageCache = new Map<string, HTMLImageElement>();
const videoCache = new Map<string, HTMLVideoElement>();
const MAX_CACHE_ITEMS = 20;

/**
 * Safely releases hardware decoders, network buffers, and RAM allocated by an HTMLVideoElement.
 * Safe across Android Chrome, Desktop Chrome, Edge, Firefox, and iOS Safari.
 */
export function releaseVideoElement(video: HTMLVideoElement | null | undefined): void {
  if (!video) return;
  try {
    video.pause();
    video.removeAttribute('src');
    video.src = '';
    video.load(); // Forces browser media engine to instantly release hardware decoder & memory
  } catch {
    /* ignore release errors */
  }
}

export class StatusPreloader {
  /**
   * Preload an array of media URLs
   */
  static preload(urls: (string | null | undefined)[]): void {
    const validUrls = urls.filter((u): u is string => Boolean(u && u.trim()));

    validUrls.forEach((url) => {
      if (imageCache.has(url) || videoCache.has(url)) return;

      const isVideo = url.includes('/video/') || url.match(/\.(mp4|webm|mov)(\?|$)/i);

      if (isVideo) {
        try {
          const video = document.createElement('video');
          video.preload = 'auto';
          video.muted = true;
          video.playsInline = true;
          video.src = url;
          videoCache.set(url, video);

          if (videoCache.size > MAX_CACHE_ITEMS) {
            const firstKey = videoCache.keys().next().value;
            if (firstKey) {
              const videoToEvict = videoCache.get(firstKey);
              releaseVideoElement(videoToEvict);
              videoCache.delete(firstKey);
            }
          }
        } catch {
          /* ignore preload failure */
        }
      } else {
        try {
          const img = new Image();
          img.src = url;
          imageCache.set(url, img);

          if (imageCache.size > MAX_CACHE_ITEMS) {
            const firstKey = imageCache.keys().next().value;
            if (firstKey) {
              imageCache.delete(firstKey);
            }
          }
        } catch {
          /* ignore preload failure */
        }
      }
    });
  }

  /**
   * Clear preloaded cache and release all hardware video decoders
   */
  static clearCache(): void {
    videoCache.forEach((video) => {
      releaseVideoElement(video);
    });
    videoCache.clear();

    imageCache.forEach((img) => {
      try {
        img.src = '';
      } catch {}
    });
    imageCache.clear();
  }
}
