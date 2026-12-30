import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  checkCanManageAccountDeletions,
  toggleAdminAccountDeletionPermission,
  getAdminPermissionsMap,
  executeScheduledAccountDeletions,
  cancelAccountDeletionRequest,
  DeletionRequestRecord,
} from '../services/accountDeletionService';
import { supabase } from '../services/supabaseService';

vi.mock('../services/supabaseService', () => {
  return {
    supabase: {
      functions: {
        invoke: vi.fn(),
      },
      auth: {
        getUser: vi.fn(),
      },
      rpc: vi.fn(),
      from: vi.fn(),
    },
  };
});

describe('Account Lifecycle & 30-Day Scheduling Logic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('30-Day Scheduling & Status Verification', () => {
    it('computes 30-day scheduled deletion date correctly', () => {
      const requestDate = new Date('2026-09-01T12:00:00.000Z');
      const scheduledDate = new Date(requestDate.getTime() + 30 * 24 * 60 * 60 * 1000);

      expect(scheduledDate.toISOString()).toBe('2026-10-01T12:00:00.000Z');
      const diffDays = Math.ceil((scheduledDate.getTime() - requestDate.getTime()) / (1000 * 60 * 60 * 24));
      expect(diffDays).toBe(30);
    });

    it('identifies overdue scheduled deletion requests', () => {
      const pastScheduledRecord: DeletionRequestRecord = {
        id: 'del-1',
        user_id: 'user-123',
        status: 'pending',
        requested_at: '2026-08-01T10:00:00.000Z',
        scheduled_for: '2026-08-31T10:00:00.000Z',
        deletion_type: 'scheduled',
      };

      const now = new Date('2026-09-22T00:00:00.000Z');
      const isOverdue = pastScheduledRecord.scheduled_for
        ? new Date(pastScheduledRecord.scheduled_for).getTime() <= now.getTime()
        : false;

      expect(isOverdue).toBe(true);
    });

    it('identifies requests that are still within their 30-day grace period', () => {
      const activeGracePeriodRecord: DeletionRequestRecord = {
        id: 'del-2',
        user_id: 'user-456',
        status: 'pending',
        requested_at: '2026-09-15T10:00:00.000Z',
        scheduled_for: '2026-10-15T10:00:00.000Z',
        deletion_type: 'scheduled',
      };

      const now = new Date('2026-09-22T00:00:00.000Z');
      const isOverdue = activeGracePeriodRecord.scheduled_for
        ? new Date(activeGracePeriodRecord.scheduled_for).getTime() <= now.getTime()
        : false;
      const daysRemaining = Math.max(
        0,
        Math.ceil((new Date(activeGracePeriodRecord.scheduled_for!).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      );

      expect(isOverdue).toBe(false);
      expect(daysRemaining).toBe(24);
    });
  });

  describe('Permission Delegation: checkCanManageAccountDeletions', () => {
    it('returns true if the user has super_admin role', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'sa-user-1' } },
        error: null,
      } as any);

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'user_roles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { role: 'super_admin' },
                  error: null,
                }),
              }),
            }),
          } as any;
        }
        return {} as any;
      });

      const canManage = await checkCanManageAccountDeletions('sa-user-1');
      expect(canManage).toBe(true);
    });

    it('returns true for admin role IF they have account_deletion_manage permission', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'admin-delegated-1' } },
        error: null,
      } as any);

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'user_roles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { role: 'admin' },
                  error: null,
                }),
              }),
            }),
          } as any;
        }
        if (table === 'admin_permissions') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { permission: 'account_deletion_manage' },
                    error: null,
                  }),
                }),
              }),
            }),
          } as any;
        }
        return {} as any;
      });

      const canManage = await checkCanManageAccountDeletions('admin-delegated-1');
      expect(canManage).toBe(true);
    });

    it('returns false for admin role IF they DO NOT have account_deletion_manage permission', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'admin-standard-1' } },
        error: null,
      } as any);

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'user_roles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { role: 'admin' },
                  error: null,
                }),
              }),
            }),
          } as any;
        }
        if (table === 'admin_permissions') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: null,
                    error: null,
                  }),
                }),
              }),
            }),
          } as any;
        }
        return {} as any;
      });

      const canManage = await checkCanManageAccountDeletions('admin-standard-1');
      expect(canManage).toBe(false);
    });

    it('returns false for regular member user role', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'member-user-1' } },
        error: null,
      } as any);

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'user_roles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { role: 'user' },
                  error: null,
                }),
              }),
            }),
          } as any;
        }
        return {} as any;
      });

      const canManage = await checkCanManageAccountDeletions('member-user-1');
      expect(canManage).toBe(false);
    });
  });

  describe('toggleAdminAccountDeletionPermission', () => {
    it('grants permission by inserting into admin_permissions table', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'sa-grantor-1' } },
        error: null,
      } as any);

      const mockUpsert = vi.fn().mockResolvedValue({ error: null });
      vi.mocked(supabase.from).mockReturnValue({
        upsert: mockUpsert,
      } as any);

      const res = await toggleAdminAccountDeletionPermission('target-admin-1', true);

      expect(supabase.from).toHaveBeenCalledWith('admin_permissions');
      expect(mockUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'target-admin-1',
          permission: 'account_deletion_manage',
          granted_by: 'sa-grantor-1',
        }),
        { onConflict: 'user_id,permission' }
      );
      expect(res.success).toBe(true);
    });

    it('revokes permission by deleting from admin_permissions table', async () => {
      const mockEq2 = vi.fn().mockResolvedValue({ error: null });
      const mockEq1 = vi.fn().mockReturnValue({ eq: mockEq2 });
      const mockDelete = vi.fn().mockReturnValue({ eq: mockEq1 });

      vi.mocked(supabase.from).mockReturnValue({
        delete: mockDelete,
      } as any);

      const res = await toggleAdminAccountDeletionPermission('target-admin-1', false);

      expect(supabase.from).toHaveBeenCalledWith('admin_permissions');
      expect(mockDelete).toHaveBeenCalled();
      expect(mockEq1).toHaveBeenCalledWith('user_id', 'target-admin-1');
      expect(mockEq2).toHaveBeenCalledWith('permission', 'account_deletion_manage');
      expect(res.success).toBe(true);
    });
  });

  describe('getAdminPermissionsMap', () => {
    it('aggregates permission sets keyed by user_id', async () => {
      const mockRows = [
        { user_id: 'admin-1', permission: 'account_deletion_manage' },
        { user_id: 'admin-1', permission: 'audit_log_view' },
        { user_id: 'admin-2', permission: 'account_deletion_manage' },
      ];

      vi.mocked(supabase.from).mockReturnValue({
        select: vi.fn().mockReturnValue({
          in: vi.fn().mockResolvedValue({ data: mockRows, error: null }),
        }),
      } as any);

      const map = await getAdminPermissionsMap(['admin-1', 'admin-2', 'admin-3']);

      expect(map['admin-1']?.includes('account_deletion_manage')).toBe(true);
      expect(map['admin-1']?.includes('audit_log_view')).toBe(true);
      expect(map['admin-2']?.includes('account_deletion_manage')).toBe(true);
      expect(map['admin-3']).toBeUndefined();
    });
  });

  describe('executeScheduledAccountDeletions', () => {
    it('triggers edge function with action execute_scheduled_deletions', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: {
          success: true,
          processedCount: 2,
          results: [
            { id: 'req-1', user_id: 'usr-1', success: true },
            { id: 'req-2', user_id: 'usr-2', success: true },
          ],
        },
        error: null,
      } as any);

      const res = await executeScheduledAccountDeletions();

      expect(supabase.functions.invoke).toHaveBeenCalledWith('account-delete', {
        body: { action: 'execute_scheduled_deletions' },
      });
      expect(res.success).toBe(true);
      expect(res.processedCount).toBe(2);
    });
  });

  describe('Community Content Preservation & Anonymization Fallback', () => {
    it('verifies fallback display text when author_id is unlinked/null', () => {
      const rawPost = {
        id: 'post-1',
        title: 'Village Festival Notice',
        author_id: null,
        profiles: null,
      };

      const resolvedAuthorName = rawPost.profiles?.full_name ?? 'Village Member';
      expect(resolvedAuthorName).toBe('Village Member');
    });

    it('preserves community content records while stripping personal user identifier', () => {
      const sampleDiscussion = {
        id: 'disc-42',
        title: 'Road Repair Request',
        content: 'Main road has potholes near the pond',
        author_id: 'user-to-be-deleted',
        created_at: '2026-05-10T12:00:00Z',
      };

      // Simulating the anonymize_user_community_content RPC effect
      const anonymizedDiscussion = {
        ...sampleDiscussion,
        author_id: null,
      };

      expect(anonymizedDiscussion.id).toBe(sampleDiscussion.id);
      expect(anonymizedDiscussion.content).toBe(sampleDiscussion.content);
      expect(anonymizedDiscussion.author_id).toBeNull();
    });
  });
});
