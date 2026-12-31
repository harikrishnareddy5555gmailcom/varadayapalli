import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Flag,
  ArrowLeft,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Loader2,
  Filter,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Eye,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { formatDistanceToNow, format } from 'date-fns';
import {
  getAdminContentReports,
  resolveContentReport,
  dismissContentReport,
  type ContentReport,
  type ReportStatus,
  type ReportContentType,
  type ReportResolution,
  REPORT_REASONS_MAP,
} from '@/services/reportService';

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pending Review', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30' },
  under_review: { label: 'Under Review', className: 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30' },
  resolved: { label: 'Resolved', className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
  dismissed: { label: 'Dismissed', className: 'bg-muted text-muted-foreground border-border' },
};

export const AdminReportsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'all'>('all');
  const [contentTypeFilter, setContentTypeFilter] = useState<ReportContentType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Resolve dialog state
  const [resolveTarget, setResolveTarget] = useState<ContentReport | null>(null);
  const [resolutionType, setResolutionType] = useState<ReportResolution>('content_removed');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [removeContent, setRemoveContent] = useState(true);

  // Dismiss dialog state
  const [dismissTarget, setDismissTarget] = useState<ContentReport | null>(null);
  const [dismissNotes, setDismissNotes] = useState('');

  const { data: reports = [], isLoading, isError, error, isRefetching, refetch } = useQuery({
    queryKey: ['admin-content-reports', statusFilter, contentTypeFilter],
    queryFn: async () => {
      const res = await getAdminContentReports({
        status: statusFilter === 'all' ? undefined : statusFilter,
        contentType: contentTypeFilter === 'all' ? undefined : contentTypeFilter,
      });
      if (res.error) throw new Error(res.error);
      return res.data;
    },
  });

  const resolveMutation = useMutation({
    mutationFn: async (params: {
      report: ContentReport;
      resolution: ReportResolution;
      notes: string;
      removeContent: boolean;
    }) => {
      const res = await resolveContentReport({
        reportId: params.report.id,
        resolution: params.resolution,
        resolutionNotes: params.notes,
        removeContent: params.removeContent,
        contentType: params.report.content_type,
        contentId: params.report.content_id,
      });
      if (!res.success) throw new Error(res.error || 'Failed to resolve report');
      return res;
    },
    onSuccess: () => {
      toast.success('Report marked as resolved');
      setResolveTarget(null);
      setResolutionNotes('');
      queryClient.invalidateQueries({ queryKey: ['admin-content-reports'] });
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to resolve report');
    },
  });

  const dismissMutation = useMutation({
    mutationFn: async (params: { reportId: string; notes: string }) => {
      const res = await dismissContentReport({
        reportId: params.reportId,
        dismissalNotes: params.notes,
      });
      if (!res.success) throw new Error(res.error || 'Failed to dismiss report');
      return res;
    },
    onSuccess: () => {
      toast.success('Report dismissed');
      setDismissTarget(null);
      setDismissNotes('');
      queryClient.invalidateQueries({ queryKey: ['admin-content-reports'] });
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to dismiss report');
    },
  });

  const filteredReports = reports.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      r.reporter_profile?.full_name?.toLowerCase().includes(q) ||
      r.reported_profile?.full_name?.toLowerCase().includes(q) ||
      r.content_type.toLowerCase().includes(q) ||
      r.reason.toLowerCase().includes(q) ||
      r.details?.toLowerCase().includes(q)
    );
  });

  const pendingCount = reports.filter((r) => r.status === 'pending').length;
  const resolvedCount = reports.filter((r) => r.status === 'resolved').length;
  const dismissedCount = reports.filter((r) => r.status === 'dismissed').length;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/admin">
            <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Flag className="h-6 w-6 text-red-600" />
              Community Reports Center
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Review, moderate, and resolve community content reports
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isRefetching}
          className="gap-2 self-start sm:self-auto rounded-xl"
        >
          <RefreshCw className={`h-4 w-4 ${isRefetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border bg-card text-card-foreground shadow-sm">
          <p className="text-xs text-muted-foreground font-medium">Total Reports</p>
          <p className="text-2xl font-bold mt-1">{reports.length}</p>
        </div>
        <div className="p-4 rounded-xl border bg-card text-card-foreground shadow-sm">
          <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">Pending Review</p>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{pendingCount}</p>
        </div>
        <div className="p-4 rounded-xl border bg-card text-card-foreground shadow-sm">
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Resolved</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{resolvedCount}</p>
        </div>
        <div className="p-4 rounded-xl border bg-card text-card-foreground shadow-sm">
          <p className="text-xs text-slate-500 font-medium">Dismissed</p>
          <p className="text-2xl font-bold text-slate-600 dark:text-slate-400 mt-1">{dismissedCount}</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-2 flex-1 max-w-sm relative">
          <Search className="w-4 h-4 absolute left-3 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reports or members..."
            className="pl-9 h-10 rounded-xl text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Tabs */}
          {(['all', 'pending', 'resolved', 'dismissed'] as const).map((s) => (
            <Button
              key={s}
              variant={statusFilter === s ? 'default' : 'outline'}
              size="sm"
              onClick={() => setStatusFilter(s)}
              className="text-xs h-9 rounded-xl capitalize"
            >
              {s === 'all' ? 'All Status' : s}
            </Button>
          ))}

          {/* Content Type Filter */}
          <Select
            value={contentTypeFilter}
            onValueChange={(val: any) => setContentTypeFilter(val)}
          >
            <SelectTrigger className="h-9 w-[130px] text-xs rounded-xl">
              <SelectValue placeholder="Content type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="post">Posts</SelectItem>
              <SelectItem value="comment">Comments</SelectItem>
              <SelectItem value="memory">Memories</SelectItem>
              <SelectItem value="discussion">Discussions</SelectItem>
              <SelectItem value="event">Events</SelectItem>
              <SelectItem value="poll">Polls</SelectItem>
              <SelectItem value="complaint">Complaints</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Reports List */}
      {isLoading ? (
        <div className="py-16 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-muted-foreground" />
          <p className="text-xs text-muted-foreground">Loading community reports...</p>
        </div>
      ) : isError ? (
        <div className="py-12 text-center border border-destructive/30 rounded-2xl bg-destructive/10 space-y-3 p-6">
          <AlertTriangle className="w-10 h-10 text-destructive mx-auto" />
          <h3 className="font-semibold text-base text-destructive">Failed to Load Content Reports</h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {(error as Error)?.message || 'Permission denied or server error while loading reports.'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 rounded-xl">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="py-16 text-center border rounded-2xl bg-card space-y-3 p-6">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <h3 className="font-semibold text-base">No Reports Found</h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {searchQuery || statusFilter !== 'all' || contentTypeFilter !== 'all'
              ? 'No reports match the selected filters.'
              : 'Community reports queue is completely clear. Everything is orderly!'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((report) => {
            const badgeInfo = STATUS_BADGES[report.status] || STATUS_BADGES.pending;
            const timeAgo = formatDistanceToNow(new Date(report.created_at), { addSuffix: true });

            return (
              <div
                key={report.id}
                className="p-4 rounded-xl border bg-card text-card-foreground shadow-sm space-y-3 transition hover:border-slate-300 dark:hover:border-slate-700"
              >
                {/* Card Top Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[11px] font-semibold uppercase tracking-wider">
                      {report.content_type}
                    </Badge>
                    <Badge variant="secondary" className="text-[11px]">
                      {REPORT_REASONS_MAP[report.reason] || report.reason}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {timeAgo}
                    </span>
                    <Badge variant="outline" className={`text-[11px] font-medium ${badgeInfo.className}`}>
                      {badgeInfo.label}
                    </Badge>
                  </div>
                </div>

                {/* Report Details */}
                <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                  <div className="flex flex-wrap gap-4 text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="text-muted-foreground font-medium">Reporter: </span>
                      {report.reporter_profile?.full_name || 'Anonymous User'}
                    </div>
                    {report.reported_profile && (
                      <div>
                        <span className="text-muted-foreground font-medium">Reported User: </span>
                        {report.reported_profile.full_name || 'Village Member'}
                      </div>
                    )}
                    <div>
                      <span className="text-muted-foreground font-medium">Content ID: </span>
                      <code className="text-[10px] bg-slate-200/60 dark:bg-slate-800 px-1 py-0.5 rounded">
                        {report.content_id.slice(0, 12)}...
                      </code>
                    </div>
                  </div>

                  {report.details && (
                    <div className="pt-1 text-slate-700 dark:text-slate-300 italic">
                      "{report.details}"
                    </div>
                  )}
                </div>

                {/* Resolution info if resolved or dismissed */}
                {report.resolution && (
                  <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 text-xs text-emerald-900 dark:text-emerald-300 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Action: </span>
                      <span className="capitalize">{report.resolution.replace(/_/g, ' ')}</span>
                      {report.resolution_notes && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                          Note: {report.resolution_notes}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Actions */}
                {report.status === 'pending' && (
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDismissTarget(report);
                        setDismissNotes('');
                      }}
                      className="text-xs h-8 rounded-lg"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      Dismiss
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => {
                        setResolveTarget(report);
                        setResolutionType('content_removed');
                        setResolutionNotes('');
                        setRemoveContent(true);
                      }}
                      className="text-xs h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      Take Action & Resolve
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Resolve Dialog */}
      <Dialog open={!!resolveTarget} onOpenChange={(open) => (!open ? setResolveTarget(null) : null)}>
        <DialogContent className="max-w-md w-[92vw] sm:w-full p-5 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              Resolve Content Report
            </DialogTitle>
            <DialogDescription className="text-xs">
              Take appropriate moderation action for reported {resolveTarget?.content_type}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Action / Resolution Type</Label>
              <Select
                value={resolutionType}
                onValueChange={(val: any) => setResolutionType(val)}
              >
                <SelectTrigger className="text-xs h-9 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="content_removed">Content Removed</SelectItem>
                  <SelectItem value="user_warned">User Warned</SelectItem>
                  <SelectItem value="user_banned">User Suspended</SelectItem>
                  <SelectItem value="no_action_needed">No Action Needed / Allowed</SelectItem>
                  <SelectItem value="other">Other Action</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {resolutionType === 'content_removed' && (
              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeContent}
                  onChange={(e) => setRemoveContent(e.target.checked)}
                  className="rounded text-red-600 focus:ring-red-500"
                />
                <span>Permanently delete reported content from database</span>
              </label>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">Resolution Notes (Optional)</Label>
              <Textarea
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Details of action taken..."
                rows={3}
                className="text-xs rounded-xl"
              />
            </div>
          </div>

          <DialogFooter className="flex gap-2 pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setResolveTarget(null)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (resolveTarget) {
                  resolveMutation.mutate({
                    report: resolveTarget,
                    resolution: resolutionType,
                    notes: resolutionNotes,
                    removeContent: resolutionType === 'content_removed' && removeContent,
                  });
                }
              }}
              disabled={resolveMutation.isPending}
              className="text-xs rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {resolveMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  Saving...
                </>
              ) : (
                'Confirm Resolution'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dismiss Dialog */}
      <Dialog open={!!dismissTarget} onOpenChange={(open) => (!open ? setDismissTarget(null) : null)}>
        <DialogContent className="max-w-md w-[92vw] sm:w-full p-5 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <XCircle className="w-5 h-5 text-slate-500" />
              Dismiss Report
            </DialogTitle>
            <DialogDescription className="text-xs">
              Dismiss this report if the content does not violate community guidelines.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 pt-2">
            <Label className="text-xs">Dismissal Reason (Optional)</Label>
            <Textarea
              value={dismissNotes}
              onChange={(e) => setDismissNotes(e.target.value)}
              placeholder="e.g., Content complies with village terms..."
              rows={3}
              className="text-xs rounded-xl"
            />
          </div>

          <DialogFooter className="flex gap-2 pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDismissTarget(null)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (dismissTarget) {
                  dismissMutation.mutate({
                    reportId: dismissTarget.id,
                    notes: dismissNotes,
                  });
                }
              }}
              disabled={dismissMutation.isPending}
              className="text-xs rounded-xl"
            >
              {dismissMutation.isPending ? 'Dismissing...' : 'Dismiss Report'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminReportsPage;
