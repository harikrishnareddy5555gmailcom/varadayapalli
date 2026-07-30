import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useVillage } from '@/contexts/VillageContext';
import { useAuth } from '@/contexts/AuthContext';
import { ShieldAlert, Search, Loader2, Trash2, Ban, CheckCircle, Key, UserCog, Download, PauseCircle, Edit, AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { downloadBlob } from '@/lib/download';
import { formatIndiaDate, formatIndiaDateForInput, formatIndiaTime, formatIndiaTimeWithSeconds } from '@/lib/dateTime';

const ACTION_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  delete:         { label: 'Deleted',        icon: <Trash2 size={13} />,       color: 'bg-destructive/15 text-red-700 border-destructive/30' },
  ban:            { label: 'Banned',         icon: <Ban size={13} />,          color: 'bg-destructive/15 text-red-700 border-destructive/30' },
  activate:       { label: 'Activated',      icon: <CheckCircle size={13} />,  color: 'bg-success/15 text-green-700 border-success/30' },
  suspend:        { label: 'Suspended',      icon: <PauseCircle size={13} />,  color: 'bg-orange-500/15 text-orange-700 border-orange-500/30' },
  suspended:      { label: 'Suspended',      icon: <PauseCircle size={13} />,  color: 'bg-orange-500/15 text-orange-700 border-orange-500/30' },
  role_change:    { label: 'Role Changed',   icon: <UserCog size={13} />,      color: 'bg-info/15 text-blue-700 border-info/30' },
  password_reset: { label: 'Password Reset', icon: <Key size={13} />,          color: 'bg-info/15 text-blue-700 border-info/30' },
};

const ENTITY_EMOJI: Record<string, string> = {
  user:       '👤',
  event:      '📅',
  project:    '🏗️',
  discussion: '💬',
  complaint:  '⚠️',
  business:   '🏢',
  post:       '📝',
  donation:   '💰',
  campaign:   '🎯',
};

const AuditLogPage: React.FC = () => {
  const { currentVillage } = useVillage();
  const { role } = useAuth();
  const qc = useQueryClient();
  const isSuperAdmin = role === 'super_admin';

  const [search,       setSearch]       = useState('');
  const [filterAction, setFilterAction] = useState('all');
  const [filterEntity, setFilterEntity] = useState('all');

  const [editingLog, setEditingLog] = useState<{ id: string; entity_name: string; action_type: string } | null>(null);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [editedLogs, setEditedLogs] = useState<Record<string, { entity_name: string; action_type: string }>>({});

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['admin-audit-log', currentVillage?.id],
    enabled: !!currentVillage,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('admin_audit_log')
        .select('*')
        .eq('village_id', currentVillage!.id)
        .order('created_at', { ascending: false })
        .limit(500);
      return data ?? [];
    },
    staleTime: 30_000,
  });

  // ── Mutations for Super Admin ──────────────────────────────────────────────
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await (supabase as any)
        .from('admin_audit_log')
        .delete()
        .eq('id', id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Database RLS blocked deletion. Please run the SQL command in Supabase SQL Editor.');
      }
    },
    onSuccess: (_, id) => {
      setDeletedIds(prev => new Set(prev).add(id));
      qc.setQueriesData({ queryKey: ['admin-audit-log'] }, (old: any) => {
        return Array.isArray(old) ? old.filter((l: any) => l.id !== id) : old;
      });
      qc.invalidateQueries({ queryKey: ['admin-audit-log'] });
      toast.success('Audit entry permanently deleted');
      setDeletingLogId(null);
    },
    onError: (err: Error) => toast.error('Delete failed: ' + err.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, entity_name, action_type }: { id: string; entity_name: string; action_type: string }) => {
      const { data, error } = await (supabase as any)
        .from('admin_audit_log')
        .update({ entity_name, action_type })
        .eq('id', id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Database RLS blocked update. Please run the SQL command in Supabase SQL Editor.');
      }
    },
    onSuccess: (_, variables) => {
      setEditedLogs(prev => ({
        ...prev,
        [variables.id]: { entity_name: variables.entity_name, action_type: variables.action_type }
      }));
      qc.setQueriesData({ queryKey: ['admin-audit-log'] }, (old: any) => {
        return Array.isArray(old)
          ? old.map((l: any) => l.id === variables.id ? { ...l, entity_name: variables.entity_name, action_type: variables.action_type } : l)
          : old;
      });
      qc.invalidateQueries({ queryKey: ['admin-audit-log'] });
      toast.success('Audit record updated');
      setEditingLog(null);
    },
    onError: (err: Error) => toast.error('Update failed: ' + err.message),
  });

  const filtered = logs
    .filter((l: any) => !deletedIds.has(l.id))
    .map((l: any) => {
      if (editedLogs[l.id]) {
        return { ...l, ...editedLogs[l.id] };
      }
      return l;
    })
    .filter((l: any) => {
      const matchSearch = !search ||
        l.entity_name?.toLowerCase().includes(search.toLowerCase()) ||
        l.performed_by_name?.toLowerCase().includes(search.toLowerCase());
      const matchAction = filterAction === 'all' || l.action_type === filterAction;
      const matchEntity = filterEntity === 'all' || l.entity_type === filterEntity;
      return matchSearch && matchAction && matchEntity;
    });

  // ── CSV Export ─────────────────────────────────────────────────────────────
  const exportCSV = async () => {
    if (filtered.length === 0) {
      toast.error('No records to export');
      return;
    }

    const headers = ['Date', 'Time', 'Action', 'Entity Type', 'Entity Name', 'Performed By', 'Details'];
    const rows = filtered.map((l: any) => {
      const date    = formatIndiaDate(l.created_at);
      const time    = formatIndiaTimeWithSeconds(l.created_at);
      const action  = ACTION_CONFIG[l.action_type]?.label ?? l.action_type;
      const details = l.metadata
        ? Object.entries(l.metadata).map(([k, v]) => `${k}=${v}`).join('; ')
        : '';
      return [
        date,
        time,
        action,
        l.entity_type ?? '',
        `"${(l.entity_name ?? l.entity_id ?? '').replace(/"/g, '""')}"`,
        `"${(l.performed_by_name ?? 'Admin').replace(/"/g, '""')}"`,
        `"${details.replace(/"/g, '""')}"`,
      ].join(',');
    });

    const csv      = [headers.join(','), ...rows].join('\n');
    await downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `audit-log-${currentVillage?.name ?? 'village'}-${formatIndiaDateForInput(new Date(), 'today')}.csv`
    );
    toast.success(`Exported ${filtered.length} records to CSV`);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 bg-destructive/10 rounded-xl flex items-center justify-center">
          <ShieldAlert size={20} className="text-destructive" />
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-foreground">Audit Log</h1>
          <p className="text-xs text-muted-foreground">Track all admin actions — who did what and when</p>
        </div>
        {/* CSV Export Button */}
        <Button
          variant="outline"
          size="sm"
          onClick={exportCSV}
          disabled={isLoading || filtered.length === 0}
          className="flex items-center gap-2 text-xs"
        >
          <Download size={14} />
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[160px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name or admin..."
            className="pl-8"
          />
        </div>
        <Select value={filterAction} onValueChange={setFilterAction}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Action" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Actions</SelectItem>
            <SelectItem value="delete">Delete</SelectItem>
            <SelectItem value="ban">Ban</SelectItem>
            <SelectItem value="activate">Activate</SelectItem>
            <SelectItem value="suspended">Suspend</SelectItem>
            <SelectItem value="role_change">Role Change</SelectItem>
            <SelectItem value="password_reset">Password Reset</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterEntity} onValueChange={setFilterEntity}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="user">User</SelectItem>
            <SelectItem value="event">Event</SelectItem>
            <SelectItem value="project">Project</SelectItem>
            <SelectItem value="discussion">Discussion</SelectItem>
            <SelectItem value="complaint">Complaint</SelectItem>
            <SelectItem value="business">Business</SelectItem>
            <SelectItem value="post">Post</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        {[
          { label: 'Total Actions',  value: logs.length,                                                  color: 'bg-muted' },
          { label: 'Deletions',      value: logs.filter((l: any) => l.action_type === 'delete').length,   color: 'bg-destructive/10' },
          { label: 'User Changes',   value: logs.filter((l: any) => l.entity_type === 'user').length,     color: 'bg-info/10' },
        ].map(s => (
          <div key={s.label} className={cn('vcp-card p-3 text-center', s.color)}>
            <p className="text-xl font-bold text-foreground">{s.value}</p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Log List */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">🛡️</div>
          <p className="font-medium text-foreground">No audit records yet</p>
          <p className="text-sm text-muted-foreground mt-1">Admin actions will appear here automatically</p>
        </div>
      ) : (
        <div className="vcp-card overflow-hidden">
          <div className="divide-y divide-border">
            {filtered.map((log: any) => {
              const actionCfg = ACTION_CONFIG[log.action_type] ?? {
                label: log.action_type,
                icon:  <ShieldAlert size={13} />,
                color: 'bg-muted text-muted-foreground border-border',
              };
              return (
                <div key={log.id} className="flex items-start gap-3 p-4 hover:bg-muted/20 transition-colors">
                  {/* Entity emoji */}
                  <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center text-lg flex-shrink-0">
                    {ENTITY_EMOJI[log.entity_type] ?? '📋'}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn('flex items-center gap-1 border rounded-full px-2 py-0.5 text-xs font-medium', actionCfg.color)}>
                        {actionCfg.icon}
                        {actionCfg.label}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground capitalize">{log.entity_type}</span>
                    </div>
                    <p className="text-sm font-medium text-foreground mt-0.5 truncate">
                      {log.entity_name ?? log.entity_id}
                    </p>
                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {Object.entries(log.metadata).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      By <span className="font-medium text-foreground">{log.performed_by_name ?? 'Admin'}</span>
                    </p>
                  </div>

                  <div className="text-right flex-shrink-0 flex flex-col items-end gap-1.5">
                    <div>
                      <p className="text-xs text-muted-foreground whitespace-nowrap">
                        {formatIndiaDate(log.created_at)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatIndiaTime(log.created_at)}
                      </p>
                    </div>

                    {/* Super Admin Action Controls */}
                    {isSuperAdmin && (
                      <div className="flex items-center gap-1 mt-1">
                        <button
                          onClick={() => setEditingLog({ id: log.id, entity_name: log.entity_name ?? '', action_type: log.action_type })}
                          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                          title="Edit Log Record"
                        >
                          <Edit size={13} />
                        </button>
                        <button
                          onClick={() => setDeletingLogId(log.id)}
                          className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors"
                          title="Delete Permanently"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edit Audit Log Dialog (Super Admin) */}
      {editingLog && (
        <Dialog open={!!editingLog} onOpenChange={() => setEditingLog(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Edit size={18} className="text-primary" />
                Edit Audit Record
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-sm font-medium">Entity / Record Name</Label>
                <Input
                  value={editingLog.entity_name}
                  onChange={e => setEditingLog({ ...editingLog, entity_name: e.target.value })}
                  className="mt-1.5"
                  placeholder="Record description or title"
                />
              </div>
              <div>
                <Label className="text-sm font-medium">Action Type</Label>
                <Select
                  value={editingLog.action_type}
                  onValueChange={v => setEditingLog({ ...editingLog, action_type: v })}
                >
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="delete">Delete</SelectItem>
                    <SelectItem value="ban">Ban</SelectItem>
                    <SelectItem value="activate">Activate</SelectItem>
                    <SelectItem value="suspended">Suspend</SelectItem>
                    <SelectItem value="role_change">Role Change</SelectItem>
                    <SelectItem value="password_reset">Password Reset</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingLog(null)}>Cancel</Button>
              <Button
                onClick={() => updateMutation.mutate(editingLog)}
                loading={updateMutation.isPending}
                loadingText="Updating..."
                className="btn-primary-gradient"
              >
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete Audit Log Confirmation Dialog (Super Admin) */}
      {deletingLogId && (
        <Dialog open={!!deletingLogId} onOpenChange={() => setDeletingLogId(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle size={18} />
                Permanently Delete Audit Record?
              </DialogTitle>
            </DialogHeader>
            <p className="text-xs text-muted-foreground py-2">
              Are you sure you want to permanently remove this audit log entry? This action cannot be undone.
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeletingLogId(null)}>Cancel</Button>
              <Button
                variant="destructive"
                onClick={() => deleteMutation.mutate(deletingLogId)}
                loading={deleteMutation.isPending}
                loadingText="Deleting..."
              >
                Permanently Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default AuditLogPage;
