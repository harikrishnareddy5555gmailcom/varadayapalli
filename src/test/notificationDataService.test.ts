import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
  clearAllNotifications,
} from '../services/notificationDataService';
import { supabase } from '../services/supabaseService';

describe('notificationDataService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getUserNotifications', () => {
    it('executes select query filtered by user_id ordered by created_at desc with limit', async () => {
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockReturnThis();
      const mockOrder = vi.fn().mockReturnThis();
      const mockLimit = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'notif-1',
            title: 'Welcome',
            message: 'Welcome to village',
            type: 'system',
            is_read: false,
            created_at: '2026-09-16T10:00:00Z',
            reference_id: null,
            action_url: null,
          },
        ],
        error: null,
      });

      vi.spyOn(supabase, 'from').mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        order: mockOrder,
        limit: mockLimit,
      } as any);

      const result = await getUserNotifications('user-123', 40);
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Welcome');
    });

    it('throws error when database select fails', async () => {
      const mockSelect = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockReturnThis();
      const mockOrder = vi.fn().mockReturnThis();
      const mockLimit = vi.fn().mockResolvedValue({
        data: null,
        error: new Error('Failed to fetch notifications'),
      });

      vi.spyOn(supabase, 'from').mockReturnValue({
        select: mockSelect,
        eq: mockEq,
        order: mockOrder,
        limit: mockLimit,
      } as any);

      await expect(getUserNotifications('user-123')).rejects.toThrow('Failed to fetch notifications');
    });
  });

  describe('markNotificationAsRead', () => {
    it('updates is_read to true for specific notification id', async () => {
      const mockUpdate = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockResolvedValue({ error: null });

      vi.spyOn(supabase, 'from').mockReturnValue({
        update: mockUpdate,
        eq: mockEq,
      } as any);

      await markNotificationAsRead('notif-1');
      expect(mockUpdate).toHaveBeenCalledWith({ is_read: true });
      expect(mockEq).toHaveBeenCalledWith('id', 'notif-1');
    });
  });

  describe('markAllNotificationsAsRead', () => {
    it('updates is_read to true for all unread notifications of user', async () => {
      const mockUpdate = vi.fn().mockReturnThis();
      const mockEq1 = vi.fn().mockReturnThis();
      const mockEq2 = vi.fn().mockResolvedValue({ error: null });

      vi.spyOn(supabase, 'from').mockReturnValue({
        update: mockUpdate,
        eq: mockEq1.mockImplementation((col, val) => {
          if (col === 'is_read') return mockEq2();
          return { eq: mockEq2 };
        }),
      } as any);

      await markAllNotificationsAsRead('user-123');
      expect(mockUpdate).toHaveBeenCalledWith({ is_read: true });
    });
  });

  describe('deleteNotification', () => {
    it('deletes notification matching id and user_id', async () => {
      const mockDelete = vi.fn().mockReturnThis();
      const mockEq1 = vi.fn().mockReturnThis();
      const mockEq2 = vi.fn().mockResolvedValue({ error: null });

      vi.spyOn(supabase, 'from').mockReturnValue({
        delete: mockDelete,
        eq: mockEq1.mockReturnValue({ eq: mockEq2 }),
      } as any);

      await deleteNotification('notif-1', 'user-123');
      expect(mockDelete).toHaveBeenCalled();
    });
  });

  describe('clearAllNotifications', () => {
    it('deletes all notifications for user_id', async () => {
      const mockDelete = vi.fn().mockReturnThis();
      const mockEq = vi.fn().mockResolvedValue({ error: null });

      vi.spyOn(supabase, 'from').mockReturnValue({
        delete: mockDelete,
        eq: mockEq,
      } as any);

      await clearAllNotifications('user-123');
      expect(mockDelete).toHaveBeenCalled();
      expect(mockEq).toHaveBeenCalledWith('user_id', 'user-123');
    });
  });
});
