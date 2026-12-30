import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  submitAccountDeletionRequest,
  getMyDeletionRequest,
  cancelAccountDeletionRequest,
  getSuperAdminDeletionRequests,
  superAdminRejectDeletionRequest,
  superAdminExecutePermanentDelete,
  deleteCurrentUserAccount,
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

describe('accountDeletionService (Phase 7 Request-Review Redesign)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('submitAccountDeletionRequest', () => {
    it('successfully calls Edge Function with action: request_deletion', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { success: true, requestId: 'req-123', status: 'pending', message: 'Request submitted' },
        error: null,
      } as any);

      const result = await submitAccountDeletionRequest('Leaving village');

      expect(supabase.functions.invoke).toHaveBeenCalledWith('account-delete', {
        body: { action: 'request_deletion', reason: 'Leaving village' },
      });
      expect(result.success).toBe(true);
      expect(result.requestId).toBe('req-123');
    });

    it('falls back to direct Supabase RPC if Edge Function is unavailable', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: null,
        error: new Error('Edge function not reachable'),
      } as any);

      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'usr-999' } },
        error: null,
      } as any);

      vi.mocked(supabase.rpc).mockResolvedValue({
        data: { success: true, requestId: 'req-rpc-1', status: 'pending', message: 'Submitted via RPC' },
        error: null,
      } as any);

      const result = await submitAccountDeletionRequest('Moving out');

      expect(supabase.rpc).toHaveBeenCalledWith('request_account_deletion', {
        p_reason: 'Moving out',
      });
      expect(result.success).toBe(true);
      expect(result.requestId).toBe('req-rpc-1');
    });

    it('falls back to direct table insert if RPC is unavailable', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: null,
        error: new Error('Edge function not reachable'),
      } as any);

      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'usr-999' } },
        error: null,
      } as any);

      vi.mocked(supabase.rpc).mockResolvedValue({
        data: null,
        error: new Error('RPC not found'),
      } as any);

      const mockSingle = vi.fn().mockResolvedValue({
        data: { id: 'req-table-1', user_id: 'usr-999', status: 'pending' },
        error: null,
      });
      const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
      const mockInsert = vi.fn().mockReturnValue({ select: mockSelect });
      vi.mocked(supabase.from).mockReturnValue({ insert: mockInsert } as any);

      const result = await submitAccountDeletionRequest('Moving out');

      expect(supabase.from).toHaveBeenCalledWith('account_deletion_requests');
      expect(result.success).toBe(true);
      expect(result.requestId).toBe('req-table-1');
    });

    it('handles already pending deletion request gracefully', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: null,
        error: new Error('Edge function not reachable'),
      } as any);

      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'usr-999' } },
        error: null,
      } as any);

      vi.mocked(supabase.rpc).mockResolvedValue({
        data: null,
        error: new Error('RPC not found'),
      } as any);

      const mockSingle = vi.fn().mockResolvedValue({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      });
      const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
      const mockInsert = vi.fn().mockReturnValue({ select: mockSelect });
      vi.mocked(supabase.from).mockReturnValue({ insert: mockInsert } as any);

      const result = await submitAccountDeletionRequest('Moving out');

      expect(result.success).toBe(true);
      expect(result.status).toBe('already_pending');
    });
  });

  describe('getMyDeletionRequest', () => {
    it('returns the active deletion request for current authenticated user', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'usr-111' } },
        error: null,
      } as any);

      const mockMaybeSingle = vi.fn().mockResolvedValue({
        data: { id: 'req-1', user_id: 'usr-111', status: 'pending', requested_at: '2026-09-19T10:00:00Z' },
        error: null,
      });
      const mockLimit = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
      const mockOrder = vi.fn().mockReturnValue({ limit: mockLimit });
      const mockIn = vi.fn().mockReturnValue({ order: mockOrder });
      const mockEq = vi.fn().mockReturnValue({ in: mockIn });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as any);

      const res = await getMyDeletionRequest();

      expect(res.data?.id).toBe('req-1');
      expect(res.data?.status).toBe('pending');
    });

    it('returns null if user is not authenticated', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: null },
        error: null,
      } as any);

      const res = await getMyDeletionRequest();
      expect(res.data).toBeNull();
    });
  });

  describe('cancelAccountDeletionRequest', () => {
    it('calls Edge Function action: cancel_request', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { success: true, message: 'Request cancelled' },
        error: null,
      } as any);

      const res = await cancelAccountDeletionRequest('req-123');

      expect(supabase.functions.invoke).toHaveBeenCalledWith('account-delete', {
        body: { action: 'cancel_request', requestId: 'req-123' },
      });
      expect(res.success).toBe(true);
    });
  });

  describe('getSuperAdminDeletionRequests', () => {
    it('fetches all deletion requests with profile details', async () => {
      const mockRequests = [
        {
          id: 'req-1',
          user_id: 'usr-1',
          status: 'pending',
        },
      ];
      const mockProfiles = [
        {
          user_id: 'usr-1',
          full_name: 'John Doe',
          mobile_number: '9876543210',
          avatar_url: null,
          gender: 'male',
        },
      ];

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'account_deletion_requests') {
          return {
            select: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: mockRequests, error: null }),
            }),
          } as any;
        }
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: mockProfiles, error: null }),
            }),
          } as any;
        }
        return {} as any;
      });

      const res = await getSuperAdminDeletionRequests();

      expect(res.data.length).toBe(1);
      expect(res.data[0].id).toBe('req-1');
      expect(res.data[0].profiles?.full_name).toBe('John Doe');
    });
  });

  describe('superAdminRejectDeletionRequest', () => {
    it('calls Edge Function with super_admin_reject action and reason', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { success: true },
        error: null,
      } as any);

      const res = await superAdminRejectDeletionRequest('req-123', 'Incomplete identity verification');

      expect(supabase.functions.invoke).toHaveBeenCalledWith('account-delete', {
        body: {
          action: 'super_admin_reject',
          requestId: 'req-123',
          rejectionReason: 'Incomplete identity verification',
        },
      });
      expect(res.success).toBe(true);
    });
  });

  describe('superAdminExecutePermanentDelete', () => {
    it('executes permanent deletion via Edge Function', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { success: true, cloudinaryResult: 'avatar_deleted' },
        error: null,
      } as any);

      const res = await superAdminExecutePermanentDelete('req-123', 'usr-target-456');

      expect(supabase.functions.invoke).toHaveBeenCalledWith('account-delete', {
        body: {
          action: 'super_admin_execute_delete',
          requestId: 'req-123',
          targetUserId: 'usr-target-456',
        },
      });
      expect(res.success).toBe(true);
      expect(res.cloudinaryResult).toBe('avatar_deleted');
    });

    it('catches financial protection conflict error from Edge Function', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: null,
        error: {
          message: 'Conflict',
          context: {
            json: async () => ({
              error: 'Cannot delete user: They are responsible for 3 expense record(s). Reassign before deletion.',
              code: 'FINANCIAL_INTEGRITY_VIOLATION',
            }),
          },
        },
      } as any);

      const res = await superAdminExecutePermanentDelete('req-123', 'usr-admin-responsible');

      expect(res.success).toBe(false);
      expect(res.error).toContain('responsible for 3 expense record(s)');
    });
  });

  describe('deleteCurrentUserAccount (backward compatibility)', () => {
    it('delegates to submitAccountDeletionRequest', async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { success: true, requestId: 'req-compat-1', status: 'pending' },
        error: null,
      } as any);

      const res = await deleteCurrentUserAccount('user-legacy-id');

      expect(res.success).toBe(true);
      expect(res.requestId).toBe('req-compat-1');
    });
  });
});
