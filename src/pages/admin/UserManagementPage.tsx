import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { sendPasswordResetEmail } from '@/services/passwordResetService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { Users, Search, Ban, CheckCircle, Loader2, Trash2, Key, PauseCircle, Eye, EyeOff, MoreVertical, ShieldAlert, BellRing, Activity, Clock, Flag, ShieldCheck } from 'lucide-react';
import { getAdminPermissionsMap, toggleAdminAccountDeletionPermission } from '@/services/accountDeletionService';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { formatDistance, formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { writeAuditLog } from '@/lib/auditLog';

const STATUS_COLOR: Record<string, string> = {
  active:    'bg-success/15 text-green-700 dark:text-green-400 border-success/30',
  pending:   'bg-warning/15 text-yellow-700 dark:text-yellow-400 border-warning/30',
  banned:    'bg-destructive/15 text-red-700 dark:text-red-400 border-destructive/30',
  suspended: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30',
};

const ROLE_ORDER: Record<string, number> = {
  super_admin: 1,
  admin: 2,
  moderator: 3,
  user: 4,
};

const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const MIN_VALID_TIMESTAMP_MS = new Date('2020-01-01T00:00:00Z').getTime();

const hasValidLastSeen = (lastSeenAt?: string | null) => {
  if (!lastSeenAt) return false;
  const lastSeenMs = new Date(lastSeenAt).getTime();
  return Number.isFinite(lastSeenMs) && lastSeenMs >= MIN_VALID_TIMESTAMP_MS;
};

const isUserOnline = (lastSeenAt?: string | null, nowMs = Date.now()) => {
  if (!hasValidLastSeen(lastSeenAt)) return false;
  const lastSeenMs = new Date(lastSeenAt!).getTime();
  return nowMs - lastSeenMs <= ONLINE_WINDOW_MS;
};

const formatLastSeenExact = (lastSeenAt?: string | null) => {
  if (!hasValidLastSeen(lastSeenAt)) return null;
  return new Date(lastSeenAt!).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
};

const formatLastSeen = (lastSeenAt?: string | null, nowMs = Date.now(), activeSecondsTotal?: number | null) => {
  if (!hasValidLastSeen(lastSeenAt)) {
    return Number(activeSecondsTotal ?? 0) >= 60 ? 'Recently signed out' : 'Not active yet';
  }
  return formatDistance(new Date(lastSeenAt!), new Date(nowMs), { addSuffix: true });
};

const formatActiveHours = (seconds?: number | null) => {
  const totalSeconds = Math.max(0, Number(seconds ?? 0));
  if (totalSeconds < 60) return '< 1 min';

  const hours = totalSeconds / 3600;
  if (hours < 1) return `${Math.floor(totalSeconds / 60)} min`;
  if (hours < 10) return `${hours.toFixed(1)} hrs`;
  return `${Math.round(hours)} hrs`;
};

// const ROLE_BADGE: Record<string, string> = {
//   super_admin: 'bg-destructive/15 text-destructive border-destructive/30',
//   admin:       'bg-primary/15 text-primary border-primary/30',
//   moderator:   'bg-info/15 text-info border-info/30',
//   user:        'bg-muted text-muted-foreground border-border',
// };
  const ROLE_BADGE: Record<string, string> = {
    super_admin: 'bg-blue-100 text-blue-700 border-blue-300',
    admin: 'bg-blue-100 text-blue-700 border-blue-300',
    moderator: 'bg-yellow-100 text-yellow-700 border-yellow-300',
    user: 'bg-gray-100 text-gray-700 border-gray-300',
  };

const UserManagementPage: React.FC = () => {
  const { role: myRole, user: currentUser, profile: currentProfile } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const isSuperAdmin = myRole === 'super_admin';
  const isAdmin = myRole === 'admin' || myRole === 'super_admin';
  // Moderators can only activate/suspend users (not admins, not ban/delete/role-change)
  const isModerator = myRole === 'moderator';

  const [search, setSearch]             = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [deleteUserId, setDeleteUserId] = useState<string | null>(null);
  const [resetUserId,  setResetUserId]  = useState<string | null>(null);
  const [suspendUserId, setSuspendUserId] = useState<string | null>(null);
  const [banUserId,     setBanUserId]     = useState<string | null>(null);
  const [showMobiles, setShowMobiles] = useState(false);
  const [editTargetUser, setEditTargetUser] = useState<any | null>(null);
  const [editMobile, setEditMobile]         = useState('');
  const [editEmail, setEditEmail]           = useState('');
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [viewTargetUser, setViewTargetUser] = useState<any | null>(null);

  // Query to check if the caller is a selected admin
  const { data: adminStatus } = useQuery({
    queryKey: ['admin-alert-status', currentUser?.id, currentVillage?.id],
    enabled: !!currentUser?.id && !!currentVillage?.id,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('admin-update-user-details', {
        body: { action: 'check-admin-status', villageId: currentVillage?.id },
      });
      if (error) {
        return { isSuperAdmin, isAdmin, isSelectedAdmin: false };
      }
      return data as { isSuperAdmin: boolean; isAdmin: boolean; isSelectedAdmin: boolean };
    },
  });

  const isSelectedAdmin = !!adminStatus?.isSelectedAdmin;
  const showActiveStatus = isSuperAdmin || isSelectedAdmin;

  const { data: serverNow } = useQuery({
    queryKey: ['server-time', 'admin-users-activity'],
    enabled: showActiveStatus,
    refetchInterval: showActiveStatus ? 30_000 : false,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('get_server_time');
      if (error) throw error;
      const serverMs = new Date(data as string).getTime();
      return Number.isFinite(serverMs) ? serverMs : Date.now();
    },
  });

  const [localTimeOffset, setLocalTimeOffset] = useState(0);

  useEffect(() => {
    if (!showActiveStatus) return;
    const interval = setInterval(() => {
      setLocalTimeOffset((prev) => prev + 1000);
    }, 1000);
    return () => clearInterval(interval);
  }, [showActiveStatus]);

  useEffect(() => {
    setLocalTimeOffset(0);
  }, [serverNow]);

  const activityNowMs = (serverNow ?? Date.now()) + localTimeOffset;

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['all-users', filterStatus, currentVillage?.id, showActiveStatus],
    refetchInterval: showActiveStatus ? 30_000 : false,
    queryFn: async () => {
      let q = supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (currentVillage?.id) {
        q = (q as any).eq('village_id', currentVillage.id);
      }
      if (filterStatus !== 'all') q = (q as any).eq('status', filterStatus);

      const { data: profiles, error } = await q;
      if (error) throw error;

      const profileList = (profiles ?? []) as any[];
      if (profileList.length === 0) return [];

      const { data: roles } = await supabase
        .from('user_roles')
        .select('user_id, role, village_id')
        .in('user_id', profileList.map((p: any) => p.user_id));

      // const rolesMap: Record<string, string> = {};
      // const roleOrder: Record<string, number> = { super_admin: 1, admin: 2, moderator: 3, user: 4 };
      // (roles ?? []).forEach((r: any) => {
      //   const existing = rolesMap[r.user_id];
      //   if (!existing || (roleOrder[r.role] ?? 99) < (roleOrder[existing] ?? 99)) {
      //     rolesMap[r.user_id] = r.role;
      //   }
      // });
      const rolesMap: Record<string, string> = {};

      (roles ?? []).forEach((r: any) => {
        const existingRole = rolesMap[r.user_id];
        if (!existingRole || (ROLE_ORDER[r.role] ?? 99) < (ROLE_ORDER[existingRole] ?? 99)) {
          rolesMap[r.user_id] = r.role;
        }
      });

      const result = profileList.map((p: any) => ({
        ...p,
        _topRole: rolesMap[p.user_id] ?? 'user',
      }));

      if (!isSuperAdmin) {
        return result.filter((u: any) => u._topRole !== 'super_admin');
      }

      return result;
    },
  });

  const { data: registrationRecipients = [], isLoading: recipientsLoading } = useQuery({
    queryKey: ['registration-notification-recipients', currentVillage?.id],
    enabled: isSuperAdmin && !!currentVillage?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('registration_notification_recipients')
        .select('user_id, village_id, enabled')
        .eq('village_id', currentVillage!.id)
        .eq('enabled', true);

      if (error) throw error;
      return (data ?? []) as Array<{ user_id: string; village_id: string | null; enabled: boolean }>;
    },
  });

  const registrationRecipientIds = new Set(registrationRecipients.map((recipient) => recipient.user_id));

  const toggleRegistrationRecipient = useMutation({
    mutationFn: async ({ userId, enabled }: { userId: string; enabled: boolean; userName?: string }) => {
      if (!isSuperAdmin) throw new Error('Only admins can change registration alerts');
      if (!currentVillage?.id) throw new Error('Select a village first');

      if (enabled) {
        const { error } = await (supabase as any)
          .from('registration_notification_recipients')
          .upsert({
            user_id: userId,
            village_id: currentVillage.id,
            enabled: true,
            selected_by: currentUser?.id ?? null,
          }, { onConflict: 'user_id,village_id' });
        if (error) throw error;
        return;
      }

      const { error } = await (supabase as any)
        .from('registration_notification_recipients')
        .update({ enabled: false, selected_by: currentUser?.id ?? null })
        .eq('user_id', userId)
        .eq('village_id', currentVillage.id);
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['registration-notification-recipients'] });
      toast.success(variables.enabled ? 'Admin will receive registration alerts' : 'Registration alerts disabled for admin');
    },
    onError: (error: Error) => toast.error(error.message || 'Failed to update registration alerts'),
  });

  const { data: adminPermissionsMap = {} } = useQuery({
    queryKey: ['admin-permissions-map'],
    queryFn: async () => {
      const adminIds = (users as any[]).filter((u: any) => u._topRole === 'admin').map((a: any) => a.user_id);
      return getAdminPermissionsMap(adminIds);
    },
    enabled: isSuperAdmin && (users as any[]).length > 0,
  });

  const toggleDeletionPermission = useMutation({
    mutationFn: async ({ userId, userName, grant }: { userId: string; userName: string; grant: boolean }) => {
      const res = await toggleAdminAccountDeletionPermission(userId, grant);
      if (!res.success) throw new Error(res.error || 'Failed to update permission');
      await writeAuditLog({
        action_type: grant ? 'grant_permission' : 'revoke_permission',
        entity_type: 'admin_permission',
        entity_id: userId,
        entity_name: userName,
        performed_by: currentUser!.id,
        performed_by_name: currentProfile?.full_name,
        village_id: currentVillage?.id,
        metadata: { permission: 'account_deletion_manage', granted: grant },
      });
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin-permissions-map'] });
      toast.success(
        variables.grant
          ? `Account Deletion permission granted to ${variables.userName}`
          : `Account Deletion permission revoked from ${variables.userName}`
      );
    },
    onError: (err: any) => toast.error(err?.message || 'Failed to update deletion permission'),
  });

  const updateStatus = useMutation({
    mutationFn: async ({ userId, status, userName }: { userId: string; status: string; userName?: string }) => {
      const { error } = await (supabase as any).from('profiles').update({ status }).eq('user_id', userId);
      if (error) throw error;
      await writeAuditLog({
        action_type: status === 'active' ? 'activate' : status,
        entity_type: 'user', entity_id: userId, entity_name: userName,
        performed_by: currentUser!.id, performed_by_name: currentProfile?.full_name,
        village_id: currentVillage?.id, metadata: { new_status: status },
      });
    },
    onSuccess: () => {
      setSuspendUserId(null); setBanUserId(null);
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      toast.success('User status updated');
    },
    onError: () => toast.error('Failed to update user'),
  });

  const assignRole = useMutation({
    mutationFn: async ({ userId, role, userName, currentRole, roleChangeLocked }: { userId: string; role: string; userName?: string; currentRole: string; roleChangeLocked?: boolean }) => {
      if (!isSuperAdmin && !isAdmin) {throw new Error('Only admins can assign roles');}
      if (userId === currentUser?.id) throw new Error('You cannot change your own role');
      if (currentRole === 'super_admin' && !isSuperAdmin) throw new Error('This account is protected');
      if (!isSuperAdmin && roleChangeLocked) throw new Error('This admin role is protected');
      if (!isSuperAdmin && currentRole === 'super_admin') throw new Error('You cannot change this protected role');
      if (!isSuperAdmin && role === 'super_admin') throw new Error('You cannot assign this protected role');

      const { error: deleteError } = await (supabase as any)
        .from('user_roles')
        .delete()
        .eq('user_id', userId)
        .neq('role', 'super_admin');

      if (deleteError) throw deleteError;

      const { error } = await (supabase as any).from('user_roles').insert({
        user_id: userId, village_id: currentVillage?.id ?? null, role, assigned_by: currentUser?.id ?? null,
      });
      if (error) throw error;
      await writeAuditLog({
        action_type: 'role_change', entity_type: 'user', entity_id: userId, entity_name: userName,
        performed_by: currentUser!.id, performed_by_name: currentProfile?.full_name,
        village_id: currentVillage?.id, metadata: { new_role: role },
      });
    },
    onMutate: async ({ userId, role }) => {
      await queryClient.cancelQueries({ queryKey: ['all-users'] });
      const previous = queryClient.getQueriesData({ queryKey: ['all-users'] });

      queryClient.setQueriesData({ queryKey: ['all-users'] }, (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((entry: any) => entry.user_id === userId ? { ...entry, _topRole: role } : entry);
      });

      return { previous };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      toast.success('Role updated');
    },
    onError: (e: Error, _vars, context) => {
      context?.previous?.forEach?.(([queryKey, data]: [unknown, unknown]) => {
        queryClient.setQueryData(queryKey as any, data);
      });
      toast.error(e.message ?? 'Failed to assign role');
    },
  });

  const toggleRoleProtection = useMutation({
    mutationFn: async ({ userId, locked, userName }: { userId: string; locked: boolean; userName?: string }) => {
      if (!isSuperAdmin) throw new Error('Only authorized admins can change protected role settings');
      const { error } = await (supabase as any)
        .from('profiles')
        .update({ role_change_locked: locked })
        .eq('user_id', userId);
      if (error) throw error;
      await writeAuditLog({
        action_type: 'role_change',
        entity_type: 'user',
        entity_id: userId,
        entity_name: userName,
        performed_by: currentUser!.id,
        performed_by_name: currentProfile?.full_name,
        village_id: currentVillage?.id,
        metadata: { role_change_locked: locked },
      });
    },
    onMutate: async ({ userId, locked }) => {
      await queryClient.cancelQueries({ queryKey: ['all-users'] });
      const previous = queryClient.getQueriesData({ queryKey: ['all-users'] });

      queryClient.setQueriesData({ queryKey: ['all-users'] }, (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((entry: any) => entry.user_id === userId ? { ...entry, role_change_locked: locked } : entry);
      });

      return { previous };
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      toast.success(variables.locked ? 'Admin role protected' : 'Admin role protection removed');
    },
    onError: (e: Error, _vars, context) => {
      context?.previous?.forEach?.(([queryKey, data]: [unknown, unknown]) => {
        queryClient.setQueryData(queryKey as any, data);
      });
      toast.error(e.message ?? 'Failed to update role protection');
    },
  });

  const deleteUser = useMutation({
    mutationFn: async ({ userId, userName }: { userId: string; userName?: string }) => {
      await (supabase as any).from('user_roles').delete().eq('user_id', userId);
      const { error } = await (supabase as any).from('profiles').delete().eq('user_id', userId);
      if (error) throw error;
      await writeAuditLog({
        action_type: 'delete', entity_type: 'user', entity_id: userId, entity_name: userName,
        performed_by: currentUser!.id, performed_by_name: currentProfile?.full_name,
        village_id: currentVillage?.id,
      });
    },
    onSuccess: () => {
      setDeleteUserId(null);
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      toast.success('User removed');
    },
    onError: () => toast.error('Failed to delete user'),
  });

  const resetPassword = useMutation({
    mutationFn: async ({ userId, userEmail, userName }: { userId: string; userEmail?: string | null; userName?: string }) => {
      if (!userEmail) {
        throw new Error('This user does not have a registered email address.');
      }

      await sendPasswordResetEmail({
        email: userEmail.trim().toLowerCase(),
        redirectTo: `${window.location.origin}/reset-password`,
      });
      await writeAuditLog({
        action_type: 'password_reset', entity_type: 'user', entity_id: userId, entity_name: userName,
        performed_by: currentUser!.id, performed_by_name: currentProfile?.full_name, village_id: currentVillage?.id,
      });
    },
    onSuccess: () => { setResetUserId(null); toast.success('Password reset link sent'); },
    onError: (e: Error) => toast.error(`Reset failed: ${e.message}`),
  });

  const updateUserDetails = useMutation({
    mutationFn: async ({ userId, mobile, email, userName }: { userId: string; mobile: string; email: string; userName?: string }) => {
      if (!isSuperAdmin) throw new Error('Only super admins can change user credentials');

      const { data, error } = await supabase.functions.invoke('admin-update-user-details', {
        body: {
          userId,
          newMobile: mobile.trim(),
          newEmail: email.trim().toLowerCase(),
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      // Write audit log
      await writeAuditLog({
        action_type: 'update_user_credentials',
        entity_type: 'user',
        entity_id: userId,
        entity_name: userName,
        performed_by: currentUser!.id,
        performed_by_name: currentProfile?.full_name,
        village_id: currentVillage?.id,
        metadata: { new_mobile: mobile, new_email: email },
      });
    },
    onSuccess: () => {
      setEditDialogOpen(false);
      setEditTargetUser(null);
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      toast.success('User credentials updated successfully');
    },
    onError: (e: Error) => {
      toast.error(e.message || 'Failed to update user credentials');
    },
  });

  const filtered = (users as any[]).filter((u: any) => {
    if (!search) return true;
    return u.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      u.mobile_number?.includes(search);
  });
  const activeNowCount = (users as any[]).filter(
    (u: any) => u.user_id === currentUser?.id || isUserOnline(u.last_seen_at, activityNowMs)
  ).length;
  const inactiveCount = Math.max(0, (users as any[]).length - activeNowCount);
  const alertEligibleAdmins = (users as any[]).filter((u: any) => u._topRole === 'admin' && u.status === 'active');

  const deleteTarget  = (users as any[]).find((u: any) => u.user_id === deleteUserId);
  const resetTarget   = (users as any[]).find((u: any) => u.user_id === resetUserId);
  const suspendTarget = (users as any[]).find((u: any) => u.user_id === suspendUserId);
  const banTarget     = (users as any[]).find((u: any) => u.user_id === banUserId);

  // Permission rules:
  // super_admin: full access
  // admin: can activate/suspend/ban user-role and moderator-role accounts, but NOT role-change/delete/reset
  // moderator: can only activate/suspend user-role accounts (NO ban, no admin-level accounts)
  const canActOn = (u: any) => {
    if (u.user_id === currentUser?.id) return false;
    if (isSuperAdmin) return true;
    if (isAdmin) return u._topRole !== 'super_admin' && !u.role_change_locked;
    if (isModerator) return u._topRole === 'user'; // moderator can only act on plain users
    return false;
  };

  const canChangeRole = (u: any) => {
    if (u.user_id === currentUser?.id) return false;
    if (u._topRole === 'super_admin') return false;
    return isSuperAdmin;
  };

  const canBan = (u: any) => {
    if (!canActOn(u)) return false;
    if (isModerator) return false; // moderators cannot ban
    return true;
  };

  const getMobileDisplay = (u: any) => {
    if (isSuperAdmin) return showMobiles ? (u.mobile_number ?? '—') : 'Hidden';
    if (u.gender === 'Female' && !u.show_mobile) return '🔒 Private';
    return (isSuperAdmin || isAdmin) ? (u.mobile_number ?? '—') : (u.show_mobile ? u.mobile_number ?? '—' : '🔒 Private');
  };

  return (
    <div className="max-w-4xl mx-auto px-3 py-5">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center flex-shrink-0">
          <Users size={20} className="text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-bold text-foreground">User Management</h1>
          <p className="text-xs text-muted-foreground">
            {(users as any[]).length} members
            {isModerator && ' · Moderator access'}
          </p>
        </div>
        {isSuperAdmin && (
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link to="/admin/reports">
              <Button
                variant="outline"
                size="sm"
                className="text-xs border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-500/10"
              >
                <Flag size={13} className="mr-1" />
                <span className="hidden sm:inline">Reports Center</span>
                <span className="sm:hidden">Reports</span>
              </Button>
            </Link>
            <Link to="/admin/deletion-requests">
              <Button
                variant="outline"
                size="sm"
                className="text-xs border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
              >
                <Trash2 size={13} className="mr-1" />
                <span className="hidden sm:inline">Deletion Requests</span>
                <span className="sm:hidden">Requests</span>
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground"
              onClick={() => setShowMobiles(!showMobiles)}
            >
              {showMobiles ? <EyeOff size={14} className="mr-1" /> : <Eye size={14} className="mr-1" />}
              <span className="hidden sm:inline">{showMobiles ? 'Hide' : 'Show'}</span>
            </Button>
          </div>
        )}
      </div>

      {/* Role notice */}
      {isModerator && (
        <div className="mb-4 p-3 bg-info/10 border border-info/20 rounded-xl text-xs text-foreground">
          🛡️ As moderator, you can activate or suspend regular users only.
        </div>
      )}
      {!isSuperAdmin && !isModerator && (
        <div className="mb-4 p-3 bg-info/10 border border-info/20 rounded-xl text-xs text-foreground">
          🔒 Female members' contact details are private by default.
        </div>
      )}

      {showActiveStatus && (
        <div className="mb-4 grid gap-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border bg-card p-3">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <Activity size={13} className="text-green-600" />
                Active now
              </div>
              <p className="mt-1 text-xl font-bold text-foreground">{activeNowCount}</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <Users size={13} className="text-muted-foreground" />
                Not active
              </div>
              <p className="mt-1 text-xl font-bold text-foreground">{inactiveCount}</p>
            </div>
            <div className="rounded-lg border bg-card p-3">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <BellRing size={13} className="text-primary" />
                Alert admins
              </div>
              <p className="mt-1 text-xl font-bold text-foreground">{registrationRecipientIds.size}</p>
            </div>
          </div>

          {isSuperAdmin && (
            <div className="rounded-lg border bg-card p-3">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground">New Registration Alerts & Activity Access</h2>
                  <p className="text-xs text-muted-foreground">Choose which admins can receive signup alerts and view live user active status.</p>
                </div>
                {recipientsLoading && <Loader2 size={16} className="animate-spin text-muted-foreground" />}
              </div>

              {alertEligibleAdmins.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">No active admins available for alert access.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {alertEligibleAdmins.map((admin: any) => {
                    const enabled = registrationRecipientIds.has(admin.user_id);
                    const updating = toggleRegistrationRecipient.isPending && toggleRegistrationRecipient.variables?.userId === admin.user_id;

                    return (
                      <button
                        type="button"
                        key={admin.user_id}
                        disabled={updating}
                        onClick={() => toggleRegistrationRecipient.mutate({ userId: admin.user_id, userName: admin.full_name, enabled: !enabled })}
                        className={cn(
                          'flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-60',
                          enabled ? 'border-primary/40 bg-primary/10' : 'border-border hover:bg-muted/40'
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">{admin.full_name}</span>
                          <span className="block text-[11px] text-muted-foreground">{enabled ? 'Alerts + Active Status On' : 'Alerts + Active Status Off'}</span>
                        </span>
                        {updating ? (
                          <Loader2 size={15} className="animate-spin text-primary" />
                        ) : (
                          <BellRing size={15} className={enabled ? 'text-primary' : 'text-muted-foreground'} />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isSuperAdmin && (
            <div className="rounded-lg border bg-card p-3">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <ShieldCheck size={16} className="text-destructive" />
                    Account Deletion Management Delegation
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Authorize specific Admins to review requests and execute immediate account deletions.
                  </p>
                </div>
              </div>

              {alertEligibleAdmins.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">No active admins available for deletion delegation.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {alertEligibleAdmins.map((admin: any) => {
                    const hasDeletionPerm = (adminPermissionsMap[admin.user_id] || []).includes('account_deletion_manage');
                    const updating =
                      toggleDeletionPermission.isPending &&
                      toggleDeletionPermission.variables?.userId === admin.user_id;

                    return (
                      <button
                        type="button"
                        key={`del-perm-${admin.user_id}`}
                        disabled={updating}
                        onClick={() =>
                          toggleDeletionPermission.mutate({
                            userId: admin.user_id,
                            userName: admin.full_name,
                            grant: !hasDeletionPerm,
                          })
                        }
                        className={cn(
                          'flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-60',
                          hasDeletionPerm ? 'border-red-500/40 bg-red-500/10' : 'border-border hover:bg-muted/40'
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">{admin.full_name}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {hasDeletionPerm ? 'Deletion Permission: GRANTED' : 'Deletion Permission: REVOKED'}
                          </span>
                        </span>
                        {updating ? (
                          <Loader2 size={15} className="animate-spin text-red-600" />
                        ) : (
                          <ShieldCheck size={15} className={hasDeletionPerm ? 'text-red-600' : 'text-muted-foreground'} />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or mobile..." className="pl-8 text-sm" />
        </div>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-[120px] flex-shrink-0 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="banned">Banned</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Users List */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">👥</div>
          <p className="font-medium text-foreground">No users found</p>
          <p className="text-sm text-muted-foreground mt-1">Try a different filter</p>
        </div>
      ) : (
        <div className="vcp-card overflow-hidden">
          <div className="divide-y divide-border">
            {filtered.map((u: any) => {
              const topRole    = u._topRole ?? 'user';
              const actionable = canActOn(u);
              const roleChangeAllowed = canChangeRole(u);
              const isSelf     = u.user_id === currentUser?.id;
              const isFemale   = u.gender === 'Female';
              const isRoleUpdating = assignRole.isPending && assignRole.variables?.userId === u.user_id;
              const isProtectionUpdating = toggleRoleProtection.isPending && toggleRoleProtection.variables?.userId === u.user_id;
              const online = u.user_id === currentUser?.id || isUserOnline(u.last_seen_at, activityNowMs);

              return (
                <div
                  key={u.id}
                  className="flex items-center gap-3 p-3 sm:p-4 hover:bg-muted/30 transition-colors cursor-pointer"
                  onClick={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('button') || target.closest('[role="combobox"]') || target.closest('[data-radix-collection-item]')) {
                      return;
                    }
                    setViewTargetUser(u);
                  }}
                >
                  {/* Avatar with live presence dot */}
                  <div className="relative flex-shrink-0">
                    <Avatar className="w-10 h-10 sm:w-9 sm:h-9">
                      {u.avatar_url ? (
                        <img src={u.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                      ) : (
                        <AvatarFallback className={cn(
                          'font-bold text-sm',
                          isFemale ? 'bg-pink-100 text-pink-700' : 'bg-primary/15 text-primary'
                        )}>
                          {u.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                        </AvatarFallback>
                      )}
                    </Avatar>
                    {showActiveStatus && (
                      <span
                        className={cn(
                          'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card',
                          online ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/40'
                        )}
                        aria-label={online ? 'Active now' : 'Offline'}
                      />
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-semibold text-sm text-foreground truncate max-w-[165px] sm:max-w-none">{u.full_name}</p>
                      {isFemale && <span className="text-xs text-pink-500">♀</span>}
                      <Badge className={cn('text-[9px] px-1.5 py-0 h-4 border flex-shrink-0', ROLE_BADGE[topRole] ?? ROLE_BADGE.user)}>
                        {(topRole === 'super_admin' || topRole === 'admin') ? '👑 Admin' : topRole === 'moderator' ? '🛡 Moderator' : 'User'}
                      </Badge>
                      {u.role_change_locked && topRole === 'admin' && (
                        <Badge className="text-[9px] px-1.5 py-0 h-4 border flex-shrink-0 bg-amber-100 text-amber-700 border-amber-300">
                          Protected
                        </Badge>
                      )}
                      {topRole === 'admin' && (adminPermissionsMap[u.user_id] || []).includes('account_deletion_manage') && (
                        <Badge className="text-[9px] px-1.5 py-0 h-4 border flex-shrink-0 bg-red-100 text-red-700 border-red-300 dark:bg-red-950/40 dark:text-red-400">
                          Deletion Manager
                        </Badge>
                      )}
                    </div>

                    {/* Account metadata */}
                    <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
                      <span className={cn('border rounded-full px-2 py-0 text-[10px] font-medium leading-4', STATUS_COLOR[u.status] ?? STATUS_COLOR.pending)}>
                        {u.status}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        📱 {getMobileDisplay(u)}
                      </span>
                      <span className="text-[10px] text-muted-foreground hidden sm:inline">
                        Joined {formatDistanceToNow(new Date(u.created_at), { addSuffix: true })}
                      </span>
                    </div>

                    {/* Presence & active time row (clean on mobile & desktop) */}
                    {showActiveStatus && (
                      <div className="flex items-center gap-x-2 gap-y-1 flex-wrap text-[10px]">
                        {online ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Active now
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40 flex-shrink-0" />
                            {hasValidLastSeen(u.last_seen_at) ? (
                              <>
                                <span>Last active {formatLastSeen(u.last_seen_at, activityNowMs, u.active_seconds_total)}</span>
                                <span className="hidden sm:inline opacity-75">· {formatLastSeenExact(u.last_seen_at)}</span>
                              </>
                            ) : (
                              <span>{formatLastSeen(u.last_seen_at, activityNowMs, u.active_seconds_total)}</span>
                            )}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted/70 px-1.5 py-0.5 text-muted-foreground font-medium">
                          <Clock size={10} />
                          {formatActiveHours(u.active_seconds_total)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {/* Role selector */}
                    {(isSuperAdmin || isAdmin) && !isSelf && (
                      <Select
                        value={topRole}
                        disabled={!roleChangeAllowed || isRoleUpdating}
                        onValueChange={role => assignRole.mutate({ userId: u.user_id, role, userName: u.full_name, currentRole: topRole, roleChangeLocked: !!u.role_change_locked })}
                      >
                        <SelectTrigger className="h-7 text-xs w-[90px] sm:w-[110px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="user">User</SelectItem>
                          <SelectItem value="moderator">Moderator</SelectItem>
                          <SelectItem value="admin">Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    )}

                    {/* Quick activate for pending */}
                    {actionable && u.status === 'pending' && (
                      <Button
                        size="sm"
                        className="h-7 text-xs bg-success/90 hover:bg-success text-white flex-shrink-0"
                        onClick={() => updateStatus.mutate({ userId: u.user_id, status: 'active', userName: u.full_name })}
                        disabled={updateStatus.isPending}
                      >
                        <CheckCircle size={11} className="sm:mr-1" />
                        <span className="hidden sm:inline">Activate</span>
                      </Button>
                    )}

                    {/* Overflow menu for more actions */}
                    {(actionable || roleChangeAllowed || isSuperAdmin) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground">
                            <MoreVertical size={14} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          {/* Activate */}
                          {actionable && u.status !== 'active' && (
                            <DropdownMenuItem
                              className="text-success focus:text-success"
                              onClick={() => updateStatus.mutate({ userId: u.user_id, status: 'active', userName: u.full_name })}
                            >
                              <CheckCircle size={13} className="mr-2" /> Activate
                            </DropdownMenuItem>
                          )}

                          {/* Suspend */}
                          {actionable && u.status !== 'suspended' && (
                            <DropdownMenuItem
                              className="text-orange-600 focus:text-orange-600"
                              onClick={() => setSuspendUserId(u.user_id)}
                            >
                              <PauseCircle size={13} className="mr-2" /> Suspend
                            </DropdownMenuItem>
                          )}

                          {/* Ban — admin & super_admin only */}
                          {canBan(u) && u.status !== 'banned' && (
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setBanUserId(u.user_id)}
                            >
                              <Ban size={13} className="mr-2" /> Ban
                            </DropdownMenuItem>
                          )}

                          {/* Super admin only */}
                          {isSuperAdmin && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-primary focus:text-primary"
                                onClick={() => {
                                  setEditTargetUser(u);
                                  setEditMobile(u.mobile_number || '');
                                  setEditEmail(u.email || '');
                                  setEditDialogOpen(true);
                                }}
                              >
                                <Users size={13} className="mr-2" /> Edit Mobile/Email
                              </DropdownMenuItem>

                              {!isSelf && (
                                <>
                                  {topRole === 'admin' && (
                                    <>
                                      <DropdownMenuItem
                                        className="text-amber-700 focus:text-amber-700"
                                        onClick={() => toggleRoleProtection.mutate({ userId: u.user_id, locked: !u.role_change_locked, userName: u.full_name })}
                                        disabled={isProtectionUpdating}
                                      >
                                        {isProtectionUpdating ? <Loader2 size={13} className="mr-2 animate-spin" /> : <ShieldAlert size={13} className="mr-2" />}
                                        {u.role_change_locked ? 'Remove Role Protection' : 'Protect Admin Role'}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        className={cn(
                                          (adminPermissionsMap[u.user_id] || []).includes('account_deletion_manage')
                                            ? 'text-rose-600 focus:text-rose-600'
                                            : 'text-emerald-600 focus:text-emerald-600'
                                        )}
                                        onClick={() => {
                                          const hasPerm = (adminPermissionsMap[u.user_id] || []).includes('account_deletion_manage');
                                          toggleDeletionPermission.mutate({
                                            userId: u.user_id,
                                            userName: u.full_name,
                                            grant: !hasPerm,
                                          });
                                        }}
                                        disabled={toggleDeletionPermission.isPending}
                                      >
                                        {toggleDeletionPermission.isPending ? (
                                          <Loader2 size={13} className="mr-2 animate-spin" />
                                        ) : (
                                          <ShieldCheck size={13} className="mr-2" />
                                        )}
                                        {(adminPermissionsMap[u.user_id] || []).includes('account_deletion_manage')
                                          ? 'Revoke Deletion Rights'
                                          : 'Grant Deletion Rights'}
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                  <DropdownMenuItem
                                    className="text-info focus:text-info"
                                    onClick={() => setResetUserId(u.user_id)}
                                  >
                                    <Key size={13} className="mr-2" /> Reset Password
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => setDeleteUserId(u.user_id)}
                                  >
                                    <Trash2 size={13} className="mr-2" /> Delete User
                                  </DropdownMenuItem>
                                </>
                              )}
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Suspend Confirmation ── */}
      <AlertDialog open={!!suspendUserId} onOpenChange={open => !open && setSuspendUserId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend User?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{suspendTarget?.full_name}</strong> will be temporarily suspended.
              You can reactivate them at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-orange-500 text-white hover:bg-orange-600"
              onClick={() => suspendUserId && updateStatus.mutate({ userId: suspendUserId, status: 'suspended', userName: suspendTarget?.full_name })}
              disabled={updateStatus.isPending}
            >
              {updateStatus.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Suspend User
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Ban Confirmation ── */}
      <AlertDialog open={!!banUserId} onOpenChange={open => !open && setBanUserId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ban User?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{banTarget?.full_name}</strong> will be permanently banned from the platform.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => banUserId && updateStatus.mutate({ userId: banUserId, status: 'banned', userName: banTarget?.full_name })}
              disabled={updateStatus.isPending}
            >
              {updateStatus.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Ban User
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Delete Confirmation ── */}
      <AlertDialog open={!!deleteUserId} onOpenChange={open => !open && setDeleteUserId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete User?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{deleteTarget?.full_name}</strong> from the village. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteUserId && deleteUser.mutate({ userId: deleteUserId, userName: deleteTarget?.full_name })}
              disabled={deleteUser.isPending}
            >
              {deleteUser.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Delete User
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Reset Password Confirmation ── */}
      <AlertDialog open={!!resetUserId} onOpenChange={open => !open && setResetUserId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset Password?</AlertDialogTitle>
            <AlertDialogDescription>
              Send a password reset link to <strong>{resetTarget?.full_name}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => resetUserId && resetPassword.mutate({ userId: resetUserId, userEmail: resetTarget?.email, userName: resetTarget?.full_name })}
              disabled={resetPassword.isPending}
            >
              {resetPassword.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Send Reset Link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Edit Credentials Dialog (Super Admin Only) ── */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => {
        setEditDialogOpen(open);
        if (!open) setEditTargetUser(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User Credentials</DialogTitle>
            <DialogDescription>
              Update the mobile number and email for <strong>{editTargetUser?.full_name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-mobile">Mobile Number</Label>
              <Input
                id="edit-mobile"
                value={editMobile}
                onChange={(e) => setEditMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile number"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-email">Email Address</Label>
              <Input
                id="edit-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                placeholder="user@example.com"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>Cancel</Button>
            <Button
              className="btn-primary-gradient"
              onClick={() => {
                if (!editMobile) {
                  toast.error('Mobile number is required');
                  return;
                }
                if (editMobile.length !== 10) {
                  toast.error('Mobile number must be exactly 10 digits');
                  return;
                }
                if (!editEmail) {
                  toast.error('Email is required');
                  return;
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
                  toast.error('Please enter a valid email address');
                  return;
                }
                updateUserDetails.mutate({
                  userId: editTargetUser.user_id,
                  mobile: editMobile,
                  email: editEmail,
                  userName: editTargetUser.full_name,
                });
              }}
              disabled={updateUserDetails.isPending}
            >
              {updateUserDetails.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── View User Details Dialog ── */}
      <Dialog open={!!viewTargetUser} onOpenChange={(open) => {
        if (!open) setViewTargetUser(null);
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Avatar className="w-8 h-8">
                {viewTargetUser?.avatar_url ? (
                  <img src={viewTargetUser.avatar_url} alt="" className="w-full h-full rounded-full object-cover" />
                ) : (
                  <AvatarFallback className="font-bold text-xs bg-primary/10 text-primary">
                    {viewTargetUser?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                  </AvatarFallback>
                )}
              </Avatar>
              <span>User Details</span>
            </DialogTitle>
            <DialogDescription>
              Profile and administrative details for this member.
            </DialogDescription>
          </DialogHeader>

          {viewTargetUser && (
            <div className="space-y-4 py-3 text-sm">
              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Full Name</span>
                <span className="col-span-2 text-foreground font-semibold">{viewTargetUser.full_name}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Gender</span>
                <span className="col-span-2 text-foreground capitalize">{viewTargetUser.gender || '—'}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Mobile Number</span>
                <span className="col-span-2 text-foreground font-mono">
                  {isSuperAdmin
                    ? (viewTargetUser.mobile_number || '—')
                    : (viewTargetUser.gender === 'Female' && !viewTargetUser.show_mobile
                        ? '🔒 Private (Restricted to Super Admin)'
                        : (viewTargetUser.mobile_number || '—')
                      )
                  }
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Email Address</span>
                <span className="col-span-2 text-foreground">{viewTargetUser.email || '—'}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Role</span>
                <span className="col-span-2 text-foreground capitalize">{viewTargetUser._topRole || 'user'}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Status</span>
                <span className="col-span-2">
                  <span className={cn('border rounded-full px-2 py-0.5 text-xs font-medium', STATUS_COLOR[viewTargetUser.status] ?? STATUS_COLOR.pending)}>
                    {viewTargetUser.status}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-b pb-2">
                <span className="font-medium text-muted-foreground">Registered</span>
                <span className="col-span-2 text-foreground text-xs">
                  {new Date(viewTargetUser.created_at).toLocaleString()}
                </span>
              </div>

              {showActiveStatus && (
                <>
                  <div className="grid grid-cols-3 gap-2 border-b pb-2">
                    <span className="font-medium text-muted-foreground">Last Seen</span>
                    <span className="col-span-2 text-foreground text-xs">
                      {viewTargetUser.user_id === currentUser?.id || isUserOnline(viewTargetUser.last_seen_at, activityNowMs)
                        ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
                            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                            Active now
                          </span>
                        )
                        : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
                              {formatLastSeen(viewTargetUser.last_seen_at, activityNowMs, viewTargetUser.active_seconds_total)}
                            </span>
                            {formatLastSeenExact(viewTargetUser.last_seen_at) && (
                              <p className="text-[11px] text-muted-foreground/80 pl-3.5">
                                {formatLastSeenExact(viewTargetUser.last_seen_at)}
                              </p>
                            )}
                          </div>
                        )
                      }
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-b pb-2">
                    <span className="font-medium text-muted-foreground">Total Active Time</span>
                    <span className="col-span-2 text-foreground font-mono text-xs">
                      {formatActiveHours(viewTargetUser.active_seconds_total)}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            {viewTargetUser && viewTargetUser.status === 'pending' && (
              <Button
                className="bg-success text-white hover:bg-success/90"
                onClick={() => {
                  updateStatus.mutate({
                    userId: viewTargetUser.user_id,
                    status: 'active',
                    userName: viewTargetUser.full_name
                  });
                  setViewTargetUser(null);
                }}
                disabled={updateStatus.isPending}
              >
                {updateStatus.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
                Approve & Activate User
              </Button>
            )}
            <Button variant="outline" onClick={() => setViewTargetUser(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default UserManagementPage;
