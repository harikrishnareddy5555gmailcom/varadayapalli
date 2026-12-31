import { supabase } from '@/services/supabaseService';

export type ReportContentType =
  | 'post'
  | 'comment'
  | 'memory'
  | 'discussion'
  | 'discussion_reply'
  | 'event'
  | 'poll'
  | 'complaint'
  | 'business'
  | 'user';

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'abusive_language'
  | 'inappropriate_content'
  | 'misinformation'
  | 'privacy_concern'
  | 'fraud_scam'
  | 'illegal_content'
  | 'duplicate_content'
  | 'other';

export type ReportStatus = 'pending' | 'under_review' | 'resolved' | 'dismissed';

export type ReportResolution =
  | 'content_removed'
  | 'user_warned'
  | 'user_banned'
  | 'no_action_needed'
  | 'other';

export interface ContentReport {
  id: string;
  reporter_user_id: string;
  village_id: string | null;
  content_type: ReportContentType;
  content_id: string;
  reported_user_id: string | null;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  resolution: ReportResolution | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
  reporter_profile?: {
    full_name: string | null;
    mobile_number?: string | null;
  };
  reported_profile?: {
    full_name: string | null;
    mobile_number?: string | null;
  };
}

export const REPORT_REASONS_MAP: Record<ReportReason, string> = {
  spam: 'Spam or unsolicited advertising',
  harassment: 'Harassment or bullying',
  abusive_language: 'Abusive, hate, or offensive language',
  inappropriate_content: 'Inappropriate or explicit media/text',
  misinformation: 'False or misleading community information',
  privacy_concern: 'Reveals private or sensitive personal data',
  fraud_scam: 'Financial fraud, scam, or deception',
  illegal_content: 'Unlawful or prohibited activity',
  duplicate_content: 'Repetitive or duplicate content',
  other: 'Other community guideline violation',
};

export interface SubmitReportParams {
  contentType: ReportContentType;
  contentId: string;
  reportedUserId?: string | null;
  villageId?: string | null;
  reason: ReportReason;
  details?: string | null;
}

/**
 * Submit a community content report.
 * Normal users can submit reports. Duplicate submissions on the same content return an informative notice.
 */
export async function submitContentReport(params: SubmitReportParams): Promise<{
  success: boolean;
  reportId?: string;
  message?: string;
  error?: string;
}> {
  try {
    const userRes = await supabase.auth.getUser();
    const userId = userRes.data?.user?.id;
    if (!userId) {
      return { success: false, error: 'You must be logged in to report content.' };
    }

    const { data, error } = await (supabase as any)
      .from('content_reports')
      .insert({
        reporter_user_id: userId,
        village_id: params.villageId || null,
        content_type: params.contentType,
        content_id: params.contentId,
        reported_user_id: params.reportedUserId || null,
        reason: params.reason,
        details: params.details?.trim() || null,
        status: 'pending',
      })
      .select('id')
      .single();

    if (error) {
      if (error.code === '23505' || error.message?.includes('duplicate')) {
        return {
          success: true,
          message: 'You have already reported this content. Our moderation team is reviewing it.',
        };
      }
      return { success: false, error: error.message || 'Failed to submit report.' };
    }

    return {
      success: true,
      reportId: data?.id,
      message: 'Thank you. Your report has been submitted for moderation review.',
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error submitting report.' };
  }
}

/**
 * Admin / Super Admin: Fetch reports with optional status and content type filtering.
 */
export async function getAdminContentReports(filters?: {
  status?: ReportStatus | 'all';
  contentType?: ReportContentType | 'all';
  villageId?: string;
}): Promise<{ data: ContentReport[]; error?: string }> {
  try {
    let query = (supabase as any)
      .from('content_reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.contentType && filters.contentType !== 'all') {
      query = query.eq('content_type', filters.contentType);
    }
    if (filters?.villageId) {
      query = query.eq('village_id', filters.villageId);
    }

    const { data: reports, error } = await query;
    if (error) {
      return { data: [], error: error.message };
    }

    if (!reports || reports.length === 0) {
      return { data: [] };
    }

    // Collect user IDs to enrich reporter & reported profiles
    const userIds = new Set<string>();
    reports.forEach((r: any) => {
      if (r.reporter_user_id) userIds.add(r.reporter_user_id);
      if (r.reported_user_id) userIds.add(r.reported_user_id);
    });

    const profilesMap: Record<string, any> = {};
    if (userIds.size > 0) {
      try {
        const { data: profiles } = await (supabase as any)
          .from('profiles')
          .select('user_id, full_name, mobile_number')
          .in('user_id', Array.from(userIds));

        if (profiles && Array.isArray(profiles)) {
          profiles.forEach((p: any) => {
            profilesMap[p.user_id] = p;
          });
        }
      } catch (err) {
        console.warn('Could not fetch profiles for reports:', err);
      }
    }

    const enriched: ContentReport[] = reports.map((r: any) => ({
      ...r,
      reporter_profile: profilesMap[r.reporter_user_id] || null,
      reported_profile: profilesMap[r.reported_user_id] || null,
    }));

    return { data: enriched };
  } catch (err: any) {
    return { data: [], error: err?.message || 'Failed to fetch content reports.' };
  }
}

/**
 * Admin / Super Admin: Resolve a report with action taken.
 */
export async function resolveContentReport(params: {
  reportId: string;
  resolution: ReportResolution;
  resolutionNotes?: string;
  removeContent?: boolean;
  contentType?: ReportContentType;
  contentId?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userRes = await supabase.auth.getUser();
    const reviewerId = userRes.data?.user?.id;

    // Optional content removal if requested
    if (params.removeContent && params.contentType && params.contentId) {
      const tableMap: Record<string, string> = {
        post: 'posts',
        comment: 'comments',
        memory: 'memories',
        discussion: 'discussions',
        discussion_reply: 'discussion_replies',
        event: 'events',
        poll: 'polls',
        complaint: 'complaints',
        business: 'businesses',
      };
      const targetTable = tableMap[params.contentType];
      if (targetTable) {
        if (params.contentType === 'post' || params.contentType === 'comment') {
          // Posts and comments use is_deleted flag across the app
          const { error: softErr } = await (supabase as any)
            .from(targetTable)
            .update({ is_deleted: true })
            .eq('id', params.contentId);
          if (softErr) {
            return {
              success: false,
              error: `Failed to soft-delete reported ${params.contentType}: ${softErr.message}. Content was left intact.`,
            };
          }
        } else if (params.contentType === 'memory') {
          // Memories use deleted_at because DELETE policy is restricted to super_admin
          const { error: memErr } = await (supabase as any)
            .from('memories')
            .update({ deleted_at: new Date().toISOString(), deleted_by: reviewerId })
            .eq('id', params.contentId);
          if (memErr) {
            return {
              success: false,
              error: `Failed to soft-delete reported memory: ${memErr.message}. Content was left intact.`,
            };
          }
        } else {
          // Other content types (discussions, replies, events, polls, complaints) use direct deletion
          const { error: delErr } = await (supabase as any)
            .from(targetTable)
            .delete()
            .eq('id', params.contentId);
          if (delErr) {
            return {
              success: false,
              error: `Failed to remove reported ${params.contentType}: ${delErr.message}. Content was left intact.`,
            };
          }
        }
      }
    }

    const { error } = await (supabase as any)
      .from('content_reports')
      .update({
        status: 'resolved',
        resolution: params.resolution,
        resolution_notes: params.resolutionNotes?.trim() || null,
        reviewed_by: reviewerId,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.reportId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to resolve report.' };
  }
}

/**
 * Admin / Super Admin: Dismiss a report as invalid or no action needed.
 */
export async function dismissContentReport(params: {
  reportId: string;
  dismissalNotes?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const userRes = await supabase.auth.getUser();
    const reviewerId = userRes.data?.user?.id;

    const { error } = await (supabase as any)
      .from('content_reports')
      .update({
        status: 'dismissed',
        resolution: 'no_action_needed',
        resolution_notes: params.dismissalNotes?.trim() || 'Dismissed by moderator.',
        reviewed_by: reviewerId,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.reportId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to dismiss report.' };
  }
}
