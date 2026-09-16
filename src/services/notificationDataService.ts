/**
 * notificationDataService.ts — Phase 1F Safe Database Portability Abstraction
 *
 * Domain data access boundary for the `notifications` entity.
 *
 * Design:
 *   React Component / Context (NotificationsBell, etc.)
 *             ↓
 *     notificationDataService
 *             ↓
 *   Current Provider: Supabase Client (authenticated, respecting RLS)
 *
 * Principle: ADD ABSTRACTION; DON'T REPLACE WORKING IMPLEMENTATION.
 *
 * All operations preserve exact filters, ordering, pagination, error handling,
 * and RLS semantics.
 */

import { supabase } from '@/services/supabaseService';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  reference_id: string | null;
  action_url?: string | null;
}

/**
 * Fetch notifications for a user ordered by created_at descending.
 */
export async function getUserNotifications(userId: string, limit = 40): Promise<NotificationItem[]> {
  const { data, error } = await (supabase as any)
    .from('notifications')
    .select('id, title, message, type, is_read, created_at, reference_id, action_url')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as NotificationItem[];
}

/**
 * Mark a single notification as read.
 */
export async function markNotificationAsRead(id: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id);

  if (error) throw error;
}

/**
 * Mark all unread notifications for a user as read.
 */
export async function markAllNotificationsAsRead(userId: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) throw error;
}

/**
 * Delete a specific notification owned by the user.
 */
export async function deleteNotification(id: string, userId: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('notifications')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw error;
}

/**
 * Delete all notifications owned by the user.
 */
export async function clearAllNotifications(userId: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('notifications')
    .delete()
    .eq('user_id', userId);

  if (error) throw error;
}
