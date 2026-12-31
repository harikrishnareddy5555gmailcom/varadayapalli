import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ShieldAlert,
  ArrowLeft,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  AlertTriangle,
  Loader2,
  UserX,
  Calendar,
  Phone,
  MessageSquare,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import {
  getSuperAdminDeletionRequests,
  superAdminRejectDeletionRequest,
  superAdminExecutePermanentDelete,
  checkCanManageAccountDeletions,
  executeScheduledAccountDeletions,
  type DeletionRequestRecord,
} from '@/services/accountDeletionService';
import { toast } from 'sonner';
import { formatDistanceToNow, format } from 'date-fns';

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pending Review', className: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/30' },
  under_review: { label: 'Under Review', className: 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30' },
  approved: { label: 'Approved', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
  completed: { label: 'Deleted / Completed', className: 'bg-muted text-muted-foreground border-border' },
  rejected: { label: 'Rejected', className: 'bg-destructive/15 text-destructive border-destructive/30' },
  cancelled: { label: 'Cancelled by User', className: 'bg-muted text-muted-foreground border-border line-through' },
};

export const AccountDeletionRequestsPage: React.FC = () => {
  const { role, user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const isSuperAdmin = role === 'super_admin';

  const { data: hasPerm = false, isLoading: isCheckingPerm } = useQuery({
    queryKey: ['account-deletion-permission', currentUser?.id],
    queryFn: () => checkCanManageAccountDeletions(currentUser?.id),
    enabled: !!currentUser?.id,
  });

  const canManage = isSuperAdmin || hasPerm;

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed' | 'rejected' | 'cancelled'>('pending');
  const [search, setSearch] = useState('');

  // Selected request for Reject dialog
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<DeletionRequestRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Selected request for Permanent Delete alert dialog
  const [deleteAlertOpen, setDeleteAlertOpen] = useState(false);
  const [targetForDelete, setTargetForDelete] = useState<DeletionRequestRecord | null>(null);
  const [typedConfirm, setTypedConfirm] = useState('');

  const { data: requests = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-account-deletion-requests'],
    queryFn: async () => {
      const res = await getSuperAdminDeletionRequests();
      if (res.error) throw new Error(res.error);
      return res.data;
    },
    enabled: canManage,
    refetchOnWindowFocus: true,
    staleTime: 1000 * 10,
  });

  const executeScheduledMutation = useMutation({
    mutationFn: async () => {
      const res = await executeScheduledAccountDeletions();
      if (!res.success) throw new Error(res.error || 'Failed to execute scheduled deletions');
      return res;
    },
    onSuccess: (data) => {
      toast.success(`Processed scheduled deletions. Accounts purged: ${data.processed ?? 0}`);
      queryClient.invalidateQueries({ queryKey: ['admin-account-deletion-requests'] });
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      queryClient.invalidateQueries({ queryKey: ['active-users-count'] });
    },
    onError: (err: any) => {
      toast.error(err.message || 'Execution error');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ requestId, reason }: { requestId: string; reason: string }) => {
      const res = await superAdminRejectDeletionRequest(requestId, reason);
      if (!res.success) throw new Error(res.error || 'Failed to reject request');
      return res;
    },
    onSuccess: () => {
      toast.success('Deletion request rejected.');
      setRejectModalOpen(false);
      setSelectedRequest(null);
      setRejectionReason('');
      queryClient.invalidateQueries({ queryKey: ['admin-account-deletion-requests'] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ requestId, userId }: { requestId: string; userId?: string | null }) => {
      const res = await superAdminExecutePermanentDelete(requestId, userId ?? null);
      if (!res.success) throw new Error(res.error || 'Failed to delete user');
      return res;
    },
    onSuccess: (data) => {
      toast.success(
        data.alreadyDeleted
          ? 'Orphaned deletion request resolved — user account was already deleted.'
          : 'Account permanently deleted and purged from system.'
      );
      setDeleteAlertOpen(false);
      setTargetForDelete(null);
      setTypedConfirm('');
      queryClient.invalidateQueries({ queryKey: ['admin-account-deletion-requests'] });
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
      queryClient.invalidateQueries({ queryKey: ['active-users-count'] });
    },
    onError: (err: Error) => {
      toast.error(`Deletion blocked or failed: ${err.message}`);
    },
  });

  if (isCheckingPerm) {
    return (
      <div className="flex flex-col items-center justify-center p-16 space-y-3">
        <Loader2 className="animate-spin text-primary" size={32} />
        <p className="text-xs text-muted-foreground">Verifying administrator permissions...</p>
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <ShieldAlert size={24} />
        </div>
        <h2 className="text-xl font-bold">Access Restricted</h2>
        <p className="text-sm text-muted-foreground">
          You need Super Administrator access or explicit 'account_deletion_manage' permission to review and process account deletions.
        </p>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin">Back to Admin Dashboard</Link>
        </Button>
      </div>
    );
  }

  const filteredRequests = requests.filter((req) => {
    if (statusFilter !== 'all' && req.status !== statusFilter) {
      if (statusFilter === 'pending' && req.status !== 'pending' && req.status !== 'under_review') {
        return false;
      }
      if (statusFilter !== 'pending' && req.status !== statusFilter) {
        return false;
      }
    }

    if (!search.trim()) return true;
    const query = search.toLowerCase();
    const name = (req.user_full_name || req.profiles?.full_name || '').toLowerCase();
    const phone = req.profiles?.mobile_number ?? '';
    const reason = req.reason?.toLowerCase() ?? '';
    return name.includes(query) || phone.includes(query) || reason.includes(query);
  });

  const pendingCount = requests.filter((r) => r.status === 'pending' || r.status === 'under_review').length;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9">
            <Link to="/admin/users">
              <ArrowLeft size={18} />
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground">Account Deletion Requests</h1>
              {pendingCount > 0 && (
                <Badge variant="destructive" className="text-xs px-2 py-0.5">
                  {pendingCount} Pending
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Review and manage 30-day scheduled deletions and permanent account purges
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() => executeScheduledMutation.mutate()}
            disabled={executeScheduledMutation.isPending}
            className="gap-1.5 text-xs h-9 bg-red-600 hover:bg-red-700 text-white"
          >
            {executeScheduledMutation.isPending ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Clock size={13} />
            )}
            <span>Execute Due Deletions</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="gap-1.5 text-xs h-9"
          >
            <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl w-full sm:w-auto overflow-x-auto text-xs">
          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
              statusFilter === 'pending'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('completed')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
              statusFilter === 'completed'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Deleted
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('rejected')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
              statusFilter === 'rejected'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Rejected
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
              statusFilter === 'all'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All History
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search by name, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Requests List */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <Loader2 size={28} className="animate-spin text-primary" />
          <p className="text-xs">Loading deletion requests...</p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="vcp-card p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <CheckCircle2 size={24} className="text-emerald-500" />
          </div>
          <h3 className="font-semibold text-foreground text-sm">No requests found</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {statusFilter === 'pending'
              ? 'There are no pending account deletion requests requiring Super Admin review.'
              : 'No account deletion requests matched the selected filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((req) => {
            const isActionable = req.status === 'pending' || req.status === 'under_review';
            const badge = STATUS_BADGE[req.status] || STATUS_BADGE.pending;

            return (
              <div
                key={req.id}
                className="vcp-card p-5 border border-border space-y-4 hover:border-border/80 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                  <div className="flex items-center gap-3">
                    <Avatar className="w-10 h-10 border border-border">
                      <AvatarImage src={req.profiles?.avatar_url ?? undefined} />
                      <AvatarFallback className="font-bold text-sm bg-primary/10 text-primary">
                        {(req.user_full_name || req.profiles?.full_name || 'U').charAt(0)?.toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-foreground">
                          {req.user_full_name || req.profiles?.full_name || 'Deleted Account'}
                        </h4>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-0.5">
                        {req.profiles?.mobile_number && (
                          <span className="flex items-center gap-1">
                            <Phone size={11} />
                            <span>{req.profiles.mobile_number}</span>
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Calendar size={11} />
                          <span>Requested {formatDistanceToNow(new Date(req.requested_at), { addSuffix: true })}</span>
                        </span>
                        {req.scheduled_for && (
                          <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                            <Clock size={11} />
                            <span>Scheduled: {format(new Date(req.scheduled_for), 'dd MMM yyyy')} ({formatDistanceToNow(new Date(req.scheduled_for), { addSuffix: true })})</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isActionable && (
                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedRequest(req);
                          setRejectionReason('');
                          setRejectModalOpen(true);
                        }}
                        className="text-xs h-8 text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        <XCircle size={13} className="mr-1" />
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setTargetForDelete(req);
                          setDeleteAlertOpen(true);
                        }}
                        className="text-xs h-8 gap-1"
                      >
                        <Trash2 size={13} />
                        Approve & Delete
                      </Button>
                    </div>
                  )}
                </div>

                {/* Reason & Details */}
                <div className="space-y-2 text-xs">
                  {req.reason ? (
                    <div className="p-3 rounded-lg bg-muted/50 border border-border/60">
                      <span className="font-semibold text-foreground flex items-center gap-1.5 mb-1">
                        <MessageSquare size={12} className="text-muted-foreground" />
                        Requester's Reason:
                      </span>
                      <p className="text-muted-foreground italic">"{req.reason}"</p>
                    </div>
                  ) : (
                    <p className="text-muted-foreground italic">No reason provided by user.</p>
                  )}

                  {req.status === 'rejected' && req.rejection_reason && (
                    <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive">
                      <span className="font-semibold">Rejection Note:</span> {req.rejection_reason}
                    </div>
                  )}

                  {req.completed_at && (
                    <p className="text-[11px] text-muted-foreground">
                      Deleted on {format(new Date(req.completed_at), 'PPP p')}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reject Request Modal */}
      <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <XCircle size={18} />
              Reject Deletion Request
            </DialogTitle>
            <DialogDescription className="text-xs">
              Provide an explanation for rejecting this user's account deletion request.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="text-xs text-muted-foreground">
              Requester: <strong className="text-foreground">{selectedRequest?.profiles?.full_name}</strong>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reason for Rejection</Label>
              <Textarea
                placeholder="E.g., User is an active village coordinator with open inquiries..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="text-xs h-24"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setRejectModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (selectedRequest) {
                  rejectMutation.mutate({
                    requestId: selectedRequest.id,
                    reason: rejectionReason.trim() || 'Request rejected by Super Admin.',
                  });
                }
              }}
              disabled={rejectMutation.isPending}
            >
              {rejectMutation.isPending ? <Loader2 size={13} className="animate-spin mr-1" /> : null}
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permanent Deletion Alert Confirmation */}
      <AlertDialog
        open={deleteAlertOpen}
        onOpenChange={(open) => {
          setDeleteAlertOpen(open);
          if (!open) setTypedConfirm('');
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle size={20} />
              Permanent Account Purge
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-xs text-left">
                <p>
                  You are about to permanently delete the account of{' '}
                  <strong className="text-foreground">
                    {targetForDelete?.user_full_name || targetForDelete?.profiles?.full_name || 'User'}
                  </strong>.
                </p>
                {!targetForDelete?.user_id && (
                  <p className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400">
                    Note: This user's auth account is already removed. Confirming will mark this orphaned request as completed.
                  </p>
                )}
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive space-y-1.5 text-left">
                  <p className="font-bold text-foreground">Data Destruction & Retention Rules:</p>
                  <p>• <strong>Personal Auth & Profile:</strong> User account, login credentials, and session tokens are completely destroyed.</p>
                  <p>• <strong>Personal Media:</strong> Profile avatar is removed from Cloudinary.</p>
                  <p>• <strong>Push Tokens:</strong> Device notification tokens are deleted.</p>
                  <p>• <strong>Community Content Preserved:</strong> Village posts, comments, memories, discussions, replies, events, polls, and complaints SURVIVE and are anonymized to "Village Member".</p>
                  <p>• <strong>Financial Safeguards:</strong> Past donation records are anonymized to protect ledger totals. Active financial coordinators cannot be deleted.</p>
                </div>

                <div className="space-y-1.5 pt-1 text-left">
                  <Label className="text-xs font-semibold text-foreground">
                    Please type <span className="font-mono text-red-600 font-bold">DELETE</span> to confirm:
                  </Label>
                  <Input
                    value={typedConfirm}
                    onChange={(e) => setTypedConfirm(e.target.value)}
                    placeholder="Type DELETE"
                    className="font-mono text-xs uppercase"
                  />
                </div>

                <p className="font-semibold text-destructive">This action is permanent and irreversible.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="sm" onClick={() => setTypedConfirm('')}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              size="sm"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (targetForDelete && typedConfirm === 'DELETE') {
                  deleteMutation.mutate({
                    requestId: targetForDelete.id,
                    userId: targetForDelete.user_id,
                  });
                }
              }}
              disabled={deleteMutation.isPending || typedConfirm !== 'DELETE'}
            >
              {deleteMutation.isPending ? <Loader2 size={14} className="animate-spin mr-1" /> : <Trash2 size={14} className="mr-1" />}
              Permanently Delete Account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AccountDeletionRequestsPage;
