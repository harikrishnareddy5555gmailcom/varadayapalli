import { supabase } from '@/services/supabaseService';

export interface AccountDeletionResult {
  success: boolean;
  requestId?: string;
  status?: string;
  message?: string;
  error?: string;
  code?: string;
}

export interface DeletionRequestRecord {
  id: string;
  user_id?: string | null;
  user_full_name?: string | null;
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'completed' | 'cancelled';
  reason?: string | null;
  requested_at: string;
  scheduled_for?: string | null;
  deletion_type?: 'immediate' | 'scheduled' | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  created_at: string;
  profiles?: {
    full_name: string | null;
    mobile_number: string | null;
    avatar_url: string | null;
    gender?: string | null;
  };
}

/**
 * Normal User: Submit an account deletion request.
 * Explains permanent deletion, submits request to Super Admin review queue.
 * Does NOT directly delete the Auth account.
 */
export async function submitAccountDeletionRequest(reason?: string): Promise<AccountDeletionResult> {
  try {
    // 1. Try secure Edge Function with fallback
    const { data, error } = await supabase.functions.invoke('account-delete', {
      body: { action: 'request_deletion', reason },
    });

    if (!error && data?.success) {
      return {
        success: true,
        requestId: data.requestId,
        status: data.status,
        message: data.message || 'Account deletion request submitted. A Super Admin will review it.',
      };
    }

    // 2. Fallback to direct Supabase RPC / table if Edge Function is unreachable
    const userRes = await supabase.auth.getUser();
    const userId = userRes.data?.user?.id;
    if (!userId) {
      return { success: false, error: 'You must be logged in to request account deletion.' };
    }

    // Check RPC first
    const rpcRes = await (supabase as any).rpc('request_account_deletion', { p_reason: reason || null });
    if (!rpcRes.error && rpcRes.data?.success) {
      return {
        success: true,
        requestId: rpcRes.data.requestId,
        status: rpcRes.data.status,
        message: rpcRes.data.message,
      };
    }

    // Direct table insert with RLS
    const { data: insertData, error: insertError } = await (supabase as any)
      .from('account_deletion_requests')
      .insert({ user_id: userId, reason: reason || null, status: 'pending' })
      .select()
      .single();

    if (insertError) {
      // If table already has pending request
      if (insertError.code === '23505' || insertError.message?.includes('duplicate')) {
        return {
          success: true,
          status: 'already_pending',
          message: 'A deletion request is already pending review.',
        };
      }
      return {
        success: false,
        error: insertError.message || 'Failed to submit deletion request.',
      };
    }

    return {
      success: true,
      requestId: insertData?.id,
      status: 'submitted',
      message: 'Account deletion request submitted. A Super Admin will review it.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to submit deletion request. Please try again.',
    };
  }
}

/**
 * Normal User: Fetch current user's active or latest deletion request.
 */
export async function getMyDeletionRequest(): Promise<{ data: DeletionRequestRecord | null; error?: string }> {
  try {
    const userRes = await supabase.auth.getUser();
    const userId = userRes.data?.user?.id;
    if (!userId) return { data: null };

    const { data, error } = await (supabase as any)
      .from('account_deletion_requests')
      .select('*')
      .eq('user_id', userId)
      .in('status', ['pending', 'under_review', 'rejected'])
      .order('requested_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return { data: null, error: error.message };
    }

    return { data: data || null };
  } catch (err: any) {
    return { data: null, error: err?.message };
  }
}

/**
 * Normal User: Cancel their own pending deletion request.
 */
export async function cancelAccountDeletionRequest(requestId?: string): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('account-delete', {
      body: { action: 'cancel_request', requestId },
    });

    if (!error && data?.success) {
      return { success: true, message: data.message };
    }

    // Fallback: RPC or direct table update
    if (requestId) {
      const rpcRes = await (supabase as any).rpc('cancel_account_deletion', { p_request_id: requestId });
      if (!rpcRes.error && rpcRes.data?.success) {
        return { success: true, message: rpcRes.data.message };
      }

      const { error: updateError } = await (supabase as any)
        .from('account_deletion_requests')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', requestId)
        .eq('status', 'pending');

      if (updateError) {
        return { success: false, error: updateError.message };
      }
    }

    return { success: true, message: 'Deletion request cancelled successfully.' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to cancel request.' };
  }
}

/**
 * Super Admin: Fetch all account deletion requests for review.
 */
export async function getSuperAdminDeletionRequests(): Promise<{ data: DeletionRequestRecord[]; error?: string }> {
  try {
    const { data: requests, error: reqError } = await (supabase as any)
      .from('account_deletion_requests')
      .select('*')
      .order('requested_at', { ascending: false });

    if (reqError) {
      return { data: [], error: reqError.message };
    }

    if (!requests || requests.length === 0) {
      return { data: [] };
    }

    const userIds = Array.from(new Set(requests.map((r: any) => r.user_id).filter(Boolean)));
    const profilesMap: Record<string, any> = {};

    if (userIds.length > 0) {
      try {
        const { data: profiles } = await (supabase as any)
          .from('profiles')
          .select('user_id, full_name, mobile_number, avatar_url, gender')
          .in('user_id', userIds);

        if (profiles && Array.isArray(profiles)) {
          for (const p of profiles) {
            profilesMap[p.user_id] = p;
          }
        }
      } catch (profileErr) {
        console.warn('Could not fetch profiles for deletion requests:', profileErr);
      }
    }

    const enriched: DeletionRequestRecord[] = requests.map((r: any) => ({
      ...r,
      profiles: profilesMap[r.user_id] || null,
    }));

    return { data: enriched };
  } catch (err: any) {
    return { data: [], error: err?.message };
  }
}

/**
 * Super Admin: Reject a deletion request.
 */
export async function superAdminRejectDeletionRequest(
  requestId: string,
  rejectionReason: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('account-delete', {
      body: {
        action: 'super_admin_reject',
        requestId,
        rejectionReason,
      },
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (!data?.success) {
      return { success: false, error: data?.error || 'Failed to reject deletion request.' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error rejecting request.' };
  }
}

/**
 * Super Admin: Permanently delete account after review.
 * Server verifies caller is Super Admin, checks financial safeguards,
 * cleans Cloudinary avatar, deletes push tokens, and deletes auth user.
 */
export async function superAdminExecutePermanentDelete(
  requestId: string,
  targetUserId?: string | null,
): Promise<{ success: boolean; error?: string; cloudinaryResult?: string; alreadyDeleted?: boolean; message?: string }> {
  try {
    const payload: Record<string, unknown> = {
      action: 'super_admin_execute_delete',
      requestId,
    };
    if (targetUserId) {
      payload.targetUserId = targetUserId;
    }

    const { data, error } = await supabase.functions.invoke('account-delete', {
      body: payload,
    });

    if (error) {
      let errMsg = error.message;
      try {
        const ctx = (error as any).context;
        if (ctx) {
          const res = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
          if (typeof res.json === 'function') {
            const body = await res.json().catch(() => null);
            if (body?.error) errMsg = body.error;
          } else if (typeof res.text === 'function') {
            const text = await res.text().catch(() => null);
            if (text) errMsg = text;
          }
        }
      } catch {
        // Fallback to error.message
      }
      return { success: false, error: errMsg };
    }

    if (!data?.success) {
      return { success: false, error: data?.error || 'Failed to delete user account.' };
    }

    return {
      success: true,
      cloudinaryResult: data.cloudinaryResult,
      alreadyDeleted: Boolean(data.alreadyDeleted),
      message: data.message,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error deleting user account.' };
  }
}

/**
 * Check if the user (or current user) has permission to manage account deletions.
 * Returns true if super_admin or admin with 'account_deletion_manage' permission.
 */
export async function checkCanManageAccountDeletions(userId?: string): Promise<boolean> {
  try {
    let targetId = userId;
    if (!targetId) {
      const userRes = await supabase.auth.getUser();
      targetId = userRes.data?.user?.id;
    }
    if (!targetId) return false;

    // 1. Check user role
    const { data: roleData } = await (supabase as any)
      .from('user_roles')
      .select('role')
      .eq('user_id', targetId)
      .maybeSingle();

    if (roleData?.role === 'super_admin') return true;
    if (roleData?.role !== 'admin') return false;

    // 2. If admin, check admin_permissions table
    const { data: permData } = await (supabase as any)
      .from('admin_permissions')
      .select('id')
      .eq('user_id', targetId)
      .eq('permission', 'account_deletion_manage')
      .maybeSingle();

    return !!permData;
  } catch (err) {
    console.warn('Error checking account deletion permissions:', err);
    return false;
  }
}

/**
 * Super Admin: Grant or revoke 'account_deletion_manage' permission for an admin user.
 */
export async function toggleAdminAccountDeletionPermission(
  adminUserId: string,
  grant: boolean,
): Promise<{ success: boolean; error?: string }> {
  try {
    const userRes = await supabase.auth.getUser();
    const currentUserId = userRes.data?.user?.id;
    if (!currentUserId) {
      return { success: false, error: 'Authentication required' };
    }

    if (grant) {
      const { error } = await (supabase as any)
        .from('admin_permissions')
        .upsert(
          {
            user_id: adminUserId,
            permission: 'account_deletion_manage',
            granted_by: currentUserId,
            granted_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,permission' }
        );

      if (error) return { success: false, error: error.message };
    } else {
      const { error } = await (supabase as any)
        .from('admin_permissions')
        .delete()
        .eq('user_id', adminUserId)
        .eq('permission', 'account_deletion_manage');

      if (error) return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update admin permission' };
  }
}

/**
 * Fetch all admin permissions for a list of user IDs or a single user ID.
 */
export async function getAdminPermissionsMap(
  userIds: string[],
): Promise<Record<string, string[]>> {
  try {
    if (!userIds || userIds.length === 0) return {};
    const { data, error } = await (supabase as any)
      .from('admin_permissions')
      .select('user_id, permission')
      .in('user_id', userIds);

    if (error || !data) return {};

    const map: Record<string, string[]> = {};
    for (const row of data) {
      if (!map[row.user_id]) map[row.user_id] = [];
      map[row.user_id].push(row.permission);
    }
    return map;
  } catch (err) {
    console.warn('Error fetching admin permissions map:', err);
    return {};
  }
}

/**
 * Trigger execution of due scheduled account deletions (+30 days elapsed).
 * Invokes the Edge Function with 'execute_scheduled_deletions'.
 */
export async function executeScheduledAccountDeletions(): Promise<{
  success: boolean;
  processed?: number;
  processedCount?: number;
  results?: any[];
  error?: string;
}> {
  try {
    const { data, error } = await supabase.functions.invoke('account-delete', {
      body: { action: 'execute_scheduled_deletions' },
    });

    if (error) {
      return { success: false, error: error.message };
    }

    const count = data?.processed ?? data?.processedCount ?? 0;
    return {
      success: true,
      processed: count,
      processedCount: count,
      results: data?.results || [],
      ...data,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to execute scheduled deletions' };
  }
}

/**
 * Backward compatibility:
 * Submits an account deletion request for review instead of directly deleting.
 */
export async function deleteCurrentUserAccount(userId: string): Promise<AccountDeletionResult> {
  return submitAccountDeletionRequest();
}

