import { describe, it, expect, vi } from 'vitest';
import { parseMediaUrl, isCloudinaryUrl } from '../services/mediaService';

describe('mediaService', () => {
  describe('isCloudinaryUrl', () => {
    it('returns true for Cloudinary resource URLs', () => {
      expect(
        isCloudinaryUrl('https://res.cloudinary.com/dhs4naqqu/image/upload/v1234/test.jpg')
      ).toBe(true);
    });

    it('returns false for non-Cloudinary URLs and falsy values', () => {
      expect(isCloudinaryUrl('https://example.com/photo.jpg')).toBe(false);
      expect(isCloudinaryUrl(null)).toBe(false);
      expect(isCloudinaryUrl(undefined)).toBe(false);
      expect(isCloudinaryUrl('')).toBe(false);
    });
  });

  describe('parseMediaUrl', () => {
    it('correctly extracts provider, cloudName, and publicId from Cloudinary URLs', () => {
      const parsed = parseMediaUrl(
        'https://res.cloudinary.com/dhs4naqqu/image/upload/v1710000000/sample.png'
      );
      expect(parsed).toEqual({
        provider: 'cloudinary',
        cloudName: 'dhs4naqqu',
        publicId: 'sample',
        resourceType: 'image',
      });
    });

    it('identifies Supabase storage URLs', () => {
      const parsed = parseMediaUrl(
        'https://vwuwhqchylhghkcjkyou.supabase.co/storage/v1/object/public/documents/file.pdf'
      );
      expect(parsed).toEqual({
        provider: 'supabase',
      });
    });

    it('returns unknown for unrecognized URLs', () => {
      const parsed = parseMediaUrl('https://s3.amazonaws.com/bucket/key.jpg');
      expect(parsed).toEqual({
        provider: 'unknown',
      });
    });

    it('returns null for null or non-string input', () => {
      expect(parseMediaUrl(null)).toBeNull();
      expect(parseMediaUrl(undefined)).toBeNull();
    });
  });
});
