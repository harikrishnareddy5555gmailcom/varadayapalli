import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  submitContentReport,
  getAdminContentReports,
  resolveContentReport,
  dismissContentReport,
} from '../services/reportService';
import { supabase } from '../services/supabaseService';

vi.mock('../services/supabaseService', () => {
  return {
    supabase: {
      auth: {
        getUser: vi.fn(),
      },
      from: vi.fn(),
    },
  };
});

describe('reportService (Universal Community Reporting)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('submitContentReport', () => {
    it('submits a report successfully when user is authenticated', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'reporter-1' } },
        error: null,
      } as any);

      const mockSingle = vi.fn().mockResolvedValue({
        data: { id: 'rep-uuid-1' },
        error: null,
      });
      const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
      const mockInsert = vi.fn().mockReturnValue({ select: mockSelect });

      vi.mocked(supabase.from).mockReturnValue({
        insert: mockInsert,
      } as any);

      const result = await submitContentReport({
        contentType: 'post',
        contentId: 'post-101',
        reportedUserId: 'user-bad',
        villageId: 'vil-1',
        reason: 'harassment',
        details: 'Offensive comments aimed at a neighbour',
      });

      expect(supabase.from).toHaveBeenCalledWith('content_reports');
      expect(mockInsert).toHaveBeenCalledWith({
        reporter_user_id: 'reporter-1',
        village_id: 'vil-1',
        content_type: 'post',
        content_id: 'post-101',
        reported_user_id: 'user-bad',
        reason: 'harassment',
        details: 'Offensive comments aimed at a neighbour',
        status: 'pending',
      });
      expect(result.success).toBe(true);
      expect(result.reportId).toBe('rep-uuid-1');
    });

    it('rejects submission if user is unauthenticated', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: null },
        error: null,
      } as any);

      const result = await submitContentReport({
        contentType: 'discussion',
        contentId: 'disc-202',
        reason: 'spam',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('logged in');
    });

    it('handles duplicate report submissions smoothly with an informative message', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'reporter-1' } },
        error: null,
      } as any);

      const mockSingle = vi.fn().mockResolvedValue({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      });
      const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
      const mockInsert = vi.fn().mockReturnValue({ select: mockSelect });

      vi.mocked(supabase.from).mockReturnValue({
        insert: mockInsert,
      } as any);

      const result = await submitContentReport({
        contentType: 'post',
        contentId: 'post-101',
        reason: 'spam',
      });

      expect(result.success).toBe(true);
      expect(result.message).toContain('already reported this content');
    });
  });

  describe('getAdminContentReports', () => {
    it('fetches reports with status and contentType filters and enriches profiles', async () => {
      const mockReports = [
        {
          id: 'rep-1',
          reporter_user_id: 'rep-user-1',
          reported_user_id: 'bad-user-1',
          content_type: 'memory',
          content_id: 'mem-1',
          reason: 'inappropriate_content',
          status: 'pending',
          created_at: '2026-09-22T08:00:00Z',
        },
      ];

      const mockProfiles = [
        { user_id: 'rep-user-1', full_name: 'Reporter Ramesh', mobile_number: '9998887771' },
        { user_id: 'bad-user-1', full_name: 'Troublemaker Suresh', mobile_number: '9998887772' },
      ];

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'content_reports') {
          const chain: any = {};
          chain.select = vi.fn().mockReturnValue(chain);
          chain.order = vi.fn().mockReturnValue(chain);
          chain.eq = vi.fn().mockReturnValue(chain);
          // resolve the promise
          chain.then = (resolve: any) => resolve({ data: mockReports, error: null });
          return chain;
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

      const res = await getAdminContentReports({ status: 'pending', contentType: 'memory' });

      expect(supabase.from).toHaveBeenCalledWith('content_reports');
      expect(res.data.length).toBe(1);
      expect(res.data[0].reporter_profile?.full_name).toBe('Reporter Ramesh');
      expect(res.data[0].reported_profile?.full_name).toBe('Troublemaker Suresh');
    });
  });

  describe('resolveContentReport', () => {
    it('resolves a report and soft-deletes reported posts using is_deleted flag', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'admin-mod-1' } },
        error: null,
      } as any);

      const mockPostUpdateEq = vi.fn().mockResolvedValue({ error: null });
      const mockPostUpdate = vi.fn().mockReturnValue({ eq: mockPostUpdateEq });

      const mockReportUpdateEq = vi.fn().mockResolvedValue({ error: null });
      const mockReportUpdate = vi.fn().mockReturnValue({ eq: mockReportUpdateEq });

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'posts') {
          return { update: mockPostUpdate } as any;
        }
        if (table === 'content_reports') {
          return { update: mockReportUpdate } as any;
        }
        return {} as any;
      });

      const res = await resolveContentReport({
        reportId: 'rep-1',
        resolution: 'content_removed',
        resolutionNotes: 'Violated anti-harassment rules',
        removeContent: true,
        contentType: 'post',
        contentId: 'post-101',
      });

      expect(supabase.from).toHaveBeenCalledWith('posts');
      expect(mockPostUpdate).toHaveBeenCalledWith({ is_deleted: true });
      expect(mockPostUpdateEq).toHaveBeenCalledWith('id', 'post-101');

      expect(supabase.from).toHaveBeenCalledWith('content_reports');
      expect(mockReportUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'resolved',
          resolution: 'content_removed',
          resolution_notes: 'Violated anti-harassment rules',
          reviewed_by: 'admin-mod-1',
        })
      );
      expect(res.success).toBe(true);
    });

    it('aborts and returns error if soft-deletion fails, leaving content intact', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'admin-mod-1' } },
        error: null,
      } as any);

      const mockPostUpdateEq = vi.fn().mockResolvedValue({ error: { message: 'Database RLS lock' } });
      const mockPostUpdate = vi.fn().mockReturnValue({ eq: mockPostUpdateEq });

      vi.mocked(supabase.from).mockImplementation((table: string) => {
        if (table === 'posts') {
          return { update: mockPostUpdate } as any;
        }
        return {} as any;
      });

      const res = await resolveContentReport({
        reportId: 'rep-2',
        resolution: 'content_removed',
        removeContent: true,
        contentType: 'post',
        contentId: 'post-102',
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('Failed to soft-delete reported post');
      expect(res.error).toContain('Content was left intact');
    });
  });

  describe('dismissContentReport', () => {
    it('dismisses a report with resolution no_action_needed', async () => {
      vi.mocked(supabase.auth.getUser).mockResolvedValue({
        data: { user: { id: 'admin-mod-2' } },
        error: null,
      } as any);

      const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq });

      vi.mocked(supabase.from).mockReturnValue({
        update: mockUpdate,
      } as any);

      const res = await dismissContentReport({
        reportId: 'rep-99',
        dismissalNotes: 'Content is compliant with village rules',
      });

      expect(supabase.from).toHaveBeenCalledWith('content_reports');
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'dismissed',
          resolution: 'no_action_needed',
          resolution_notes: 'Content is compliant with village rules',
          reviewed_by: 'admin-mod-2',
        })
      );
      expect(res.success).toBe(true);
    });
  });
});
