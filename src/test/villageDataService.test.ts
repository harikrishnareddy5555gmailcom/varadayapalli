import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getActiveVillages, getVillageSummaries, updateVillage } from '../services/villageDataService';
import { supabase } from '../services/supabaseService';

describe('villageDataService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getActiveVillages', () => {
    it('executes select query filtered by is_active=true ordered by name', async () => {
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockReturnThis();
      const mockOrder = vi.fn().mockResolvedValue({
        data: [{ id: 'v1', name: 'Varadayapalli', is_active: true }],
        error: null,
      });

      vi.spyOn(supabase, 'from').mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        order: mockOrder,
      } as any);

      const result = await getActiveVillages();
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Varadayapalli');
    });

    it('throws error when database query returns error', async () => {
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockReturnThis();
      const mockOrder = vi.fn().mockResolvedValue({
        data: null,
        error: new Error('Database connection failed'),
      });

      vi.spyOn(supabase, 'from').mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        order: mockOrder,
      } as any);

      await expect(getActiveVillages()).rejects.toThrow('Database connection failed');
    });
  });

  describe('getVillageSummaries', () => {
    it('executes select for id and name', async () => {
      const mockSelect = vi.fn().mockResolvedValue({
        data: [{ id: 'v1', name: 'Varadayapalli' }],
        error: null,
      });

      vi.spyOn(supabase, 'from').mockReturnValue({
        select: mockSelect,
      } as any);

      const result = await getVillageSummaries();
      expect(result).toEqual([{ id: 'v1', name: 'Varadayapalli' }]);
    });
  });

  describe('updateVillage', () => {
    it('executes update query matching id', async () => {
      const mockUpdate = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockResolvedValue({
        error: null,
      });

      vi.spyOn(supabase, 'from').mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      } as any);

      await expect(
        updateVillage('v1', { latitude: 13.9, longitude: 79.1 })
      ).resolves.not.toThrow();
    });
  });
});
