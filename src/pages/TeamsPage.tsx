import React, { useDeferredValue, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  Users, Plus, X, Loader2, Trash2, UserPlus,
  CheckCircle2, Clock, Circle, ChevronDown, ChevronUp,
  ListTodo, Crown, Shield, User as UserIcon, AlertCircle,
  Pin, PinOff, MessageCircle, Send, Activity, Download,
  CheckCheck, ToggleLeft, ToggleRight, ArrowRightLeft
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { downloadBlob } from '@/lib/download';
import { format, isPast, isToday } from 'date-fns';
import { cn } from '@/lib/utils';
import TeamChatPanel from '@/components/teams/TeamChatPanel';

const TEAM_CATEGORIES = [
  'Youth Team', 'Village Development', 'Temple Committee',
  'Festival Organizing', 'Water Management', 'Agriculture',
  'Education', 'Health & Sanitation', 'General'
];

const TASK_STATUSES = {
  pending:     { label: 'Pending',     color: 'bg-muted text-muted-foreground border-border',          icon: <Circle size={12} /> },
  in_progress: { label: 'In Progress', color: 'bg-info/15 text-blue-700 border-info/30',               icon: <Clock size={12} /> },
  completed:   { label: 'Completed',   color: 'bg-success/15 text-green-700 border-success/30',        icon: <CheckCircle2 size={12} /> },
  blocked:     { label: 'Blocked',     color: 'bg-destructive/15 text-red-700 border-destructive/30',  icon: <AlertCircle size={12} /> },
};

const PRIORITY_CONFIG = {
  low:    { label: 'Low',    color: 'text-muted-foreground' },
  medium: { label: 'Medium', color: 'text-warning' },
  high:   { label: 'High',   color: 'text-destructive' },
};

const ROLE_IN_TEAM = ['leader', 'co-leader', 'member'];

// ── helpers ──────────────────────────────────────────────────────────────────

// function logActivity(teamId: string, actorId: string, action: string, targetLabel?: string) {
//   return (supabase as any).from('team_activity_log').insert({
//     team_id: teamId, actor_id: actorId, action, target_label: targetLabel ?? null,
//   });
// }
// Replace the logActivity function at the top of TeamsPage.tsx with this:
// It is now completely silent — never throws, never blocks

async function logActivity(
  teamId: string,
  actorId: string | null | undefined,
  action: string,
  targetLabel?: string
) {
  try {
    if (!actorId) return; // skip if user not loaded yet
    await (supabase as any).from('team_activity_log').insert({
      team_id: teamId,
      actor_id: actorId,
      action,
      target_label: targetLabel ?? null,
    });
  } catch {
    // silently ignore — activity log is non-critical
  }
}

// ── Task Comments ─────────────────────────────────────────────────────────────

const TaskComments: React.FC<{ taskId: string }> = ({ taskId }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');

  const { data: comments = [] } = useQuery({
    queryKey: ['task-comments', taskId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_task_comments')
        .select('*, profiles(full_name)')
        .eq('task_id', taskId)
        .order('created_at', { ascending: true });
      return data ?? [];
    },
  });

  const addComment = useMutation({
    mutationFn: async () => {
      if (!text.trim()) return;
      const { error } = await (supabase as any).from('team_task_comments').insert({
        task_id: taskId, user_id: user!.id, content: text.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setText('');
      queryClient.invalidateQueries({ queryKey: ['task-comments', taskId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteComment = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('team_task_comments').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['task-comments', taskId] }),
  });

  return (
    <div className="mt-2 pt-2 border-t border-border/50 space-y-1.5">
      {comments.map((c: any) => (
        <div key={c.id} className="flex items-start gap-1.5 text-[11px]">
          <Avatar className="w-4 h-4 flex-shrink-0 mt-0.5">
            <AvatarFallback className="text-[8px] bg-primary/10 text-primary font-bold">
              {c.profiles?.full_name?.charAt(0)}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <span className="font-semibold text-foreground">{c.profiles?.full_name} </span>
            <span className="text-muted-foreground">{c.content}</span>
          </div>
          {c.user_id === user?.id && (
            <button onClick={() => deleteComment.mutate(c.id)} className="text-muted-foreground hover:text-destructive flex-shrink-0">
              <X size={9} />
            </button>
          )}
        </div>
      ))}
      <div className="flex gap-1.5">
        <Input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && addComment.mutate()}
          placeholder="Add comment…"
          className="h-6 text-[11px] flex-1"
        />
        <button
          onClick={() => addComment.mutate()}
          disabled={!text.trim() || addComment.isPending}
          className="text-primary hover:text-primary/80 disabled:opacity-40"
        >
          <Send size={12} />
        </button>
      </div>
    </div>
  );
};

// ── Team Activity Log ─────────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
  member_added:    '👤 Member added',
  member_removed:  '👤 Member removed',
  task_created:    '📝 Task created',
  task_completed:  '✅ Task completed',
  team_pinned:     '📌 Team pinned',
  team_unpinned:   '📌 Team unpinned',
  team_deactivated:'🔴 Team deactivated',
  team_activated:  '🟢 Team activated',
  ownership_transferred: '🔀 Ownership transferred',
};

const TeamActivityLog: React.FC<{ teamId: string }> = ({ teamId }) => {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['team-activity', teamId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_activity_log')
        .select('*, profiles(full_name)')
        .eq('team_id', teamId)
        .order('created_at', { ascending: false })
        .limit(10);
      return data ?? [];
    },
  });

  return (
    <div className="mt-4 pt-4 border-t border-border space-y-2">
      <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
        <Activity size={12} /> Recent Activity
      </h5>
      {isLoading ? (
        <Loader2 size={14} className="animate-spin text-primary" />
      ) : logs.length === 0 ? (
        <p className="text-xs text-muted-foreground">No activity yet.</p>
      ) : (
        <div className="space-y-1">
          {logs.map((l: any) => (
            <div key={l.id} className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">
                {ACTION_LABELS[l.action] ?? l.action}
                {l.target_label && <span className="font-medium text-foreground"> — {l.target_label}</span>}
              </span>
              <span className="text-muted-foreground/60 flex-shrink-0 ml-2">
                {format(new Date(l.created_at), 'dd MMM, HH:mm')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Team Tasks Panel ──────────────────────────────────────────────────────────

const TeamTasksPanel: React.FC<{ team: any; isAdmin: boolean }> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState('medium');
  const [taskDue, setTaskDue] = useState('');
  const [assignTo, setAssignTo] = useState('');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['team-tasks', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_tasks')
        .select('*, profiles!team_tasks_assigned_to_fkey(full_name), creator:profiles!team_tasks_created_by_fkey(full_name)')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ['team-members', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_members')
        .select('*, profiles(full_name, user_id)')
        .eq('team_id', team.id);
      return data ?? [];
    },
  });

  // ── Stats ──────────────────────────────────────────────────────────────────
  const completedCount = tasks.filter((t: any) => t.status === 'completed').length;
  const progressPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const createTask = useMutation({
    mutationFn: async () => {
      if (!taskTitle.trim()) throw new Error('Task title required');
      const { error } = await (supabase as any).from('team_tasks').insert({
        team_id: team.id, title: taskTitle, description: taskDesc || null,
        priority: taskPriority, due_date: taskDue || null,
        assigned_to: assignTo || null, created_by: user!.id, status: 'pending',
      });
      if (error) throw error;
      await logActivity(team.id, user!.id, 'task_created', taskTitle);
    },
    onSuccess: () => {
      setShowForm(false); setTaskTitle(''); setTaskDesc(''); setTaskPriority('medium'); setTaskDue(''); setAssignTo('');
      queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
      toast.success('Task created!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateTaskStatus = useMutation({
    mutationFn: async ({ id, status, title }: { id: string; status: string; title: string }) => {
      const { error } = await (supabase as any).from('team_tasks').update({ status }).eq('id', id);
      if (error) throw error;
      if (status === 'completed') await logActivity(team.id, user!.id, 'task_completed', title);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
    },
  });

  const deleteTask = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('team_tasks').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] }),
  });

  // Bulk: mark all complete
  const markAllComplete = useMutation({
    mutationFn: async () => {
      const pending = tasks.filter((t: any) => t.status !== 'completed').map((t: any) => t.id);
      if (!pending.length) return;
      const { error } = await (supabase as any).from('team_tasks').update({ status: 'completed' }).in('id', pending);
      if (error) throw error;
      await logActivity(team.id, user!.id, 'task_completed', `All ${pending.length} tasks`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
      toast.success('All tasks marked complete!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Export tasks as CSV
  const exportTasks = async () => {
    const header = 'Title,Status,Priority,Assigned To,Due Date\n';
    const rows = tasks.map((t: any) =>
      `"${t.title}","${t.status}","${t.priority}","${t.profiles?.full_name ?? ''}","${t.due_date ?? ''}"`
    ).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    await downloadBlob(blob, `${team.name.replace(/\s+/g, '_')}_tasks.csv`);
  };

  return (
    <div className="mt-4 pt-4 border-t border-border space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
          <ListTodo size={12} /> Tasks ({tasks.length})
        </h5>
        <div className="flex items-center gap-2">
          {isAdmin && tasks.some((t: any) => t.status !== 'completed') && (
            <button onClick={() => markAllComplete.mutate()} className="text-xs text-success hover:underline flex items-center gap-1">
              <CheckCheck size={11} /> Complete all
            </button>
          )}
          {tasks.length > 0 && (
            <button onClick={exportTasks} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
              <Download size={11} /> CSV
            </button>
          )}
          {isAdmin && (
            <button onClick={() => setShowForm(v => !v)} className="text-xs text-primary hover:underline flex items-center gap-1">
              {showForm ? <X size={11} /> : <Plus size={11} />}
              {showForm ? 'Cancel' : 'Add task'}
            </button>
          )}
        </div>
      </div>

      {/* Progress bar */}
      {tasks.length > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>{completedCount} / {tasks.length} completed</span>
            <span>{progressPct}%</span>
          </div>
          <Progress value={progressPct} className="h-1.5" />
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <div className="bg-muted/30 rounded-xl p-3 space-y-2 animate-fade-in-up">
          <Input value={taskTitle} onChange={e => setTaskTitle(e.target.value)} placeholder="Task title…" className="text-sm h-8" />
          <Textarea value={taskDesc} onChange={e => setTaskDesc(e.target.value)} placeholder="Description (optional)" className="text-xs resize-none" rows={2} />
          <div className="grid grid-cols-2 gap-2">
            <Select value={taskPriority} onValueChange={setTaskPriority}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Priority" /></SelectTrigger>
              <SelectContent>
                {Object.entries(PRIORITY_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input type="date" value={taskDue} onChange={e => setTaskDue(e.target.value)} className="h-8 text-xs" />
          </div>
          <Select value={assignTo} onValueChange={setAssignTo}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Assign to member" /></SelectTrigger>
            <SelectContent>
              {members.map((m: any) => (
                <SelectItem key={m.user_id} value={m.user_id}>{m.profiles?.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" className="btn-primary-gradient h-7 text-xs w-full" onClick={() => createTask.mutate()} disabled={createTask.isPending}>
            {createTask.isPending && <Loader2 size={12} className="mr-1 animate-spin" />} Create task
          </Button>
        </div>
      )}

      {/* Task list */}
      {isLoading ? (
        <div className="flex justify-center py-2"><Loader2 size={16} className="animate-spin text-primary" /></div>
      ) : tasks.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-3">No tasks yet. Add one above!</p>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {tasks.map((t: any) => {
            const statusCfg = TASK_STATUSES[t.status as keyof typeof TASK_STATUSES];
            const priorityCfg = PRIORITY_CONFIG[t.priority as keyof typeof PRIORITY_CONFIG];
            const isOverdue = t.due_date && t.status !== 'completed' && isPast(new Date(t.due_date)) && !isToday(new Date(t.due_date));
            const isDueToday = t.due_date && isToday(new Date(t.due_date)) && t.status !== 'completed';
            const commentsExpanded = expandedTaskId === t.id;

            return (
              <div
                key={t.id}
                className={cn(
                  'bg-card rounded-lg border p-2.5 text-xs transition-colors',
                  isOverdue ? 'border-destructive/50 bg-destructive/5' : 'border-border',
                )}
              >
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={cn('font-semibold', isOverdue ? 'text-destructive' : 'text-foreground')}>{t.title}</span>
                      <span className={cn('font-medium', priorityCfg?.color)}>• {priorityCfg?.label}</span>
                      {isOverdue && <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4">Overdue</Badge>}
                      {isDueToday && <Badge className="text-[9px] px-1 py-0 h-4 bg-warning/20 text-warning border-warning/30">Due today</Badge>}
                    </div>
                    {t.description && <p className="text-muted-foreground mt-0.5 line-clamp-1">{t.description}</p>}
                    <div className="flex items-center gap-2 mt-1 flex-wrap text-muted-foreground">
                      {t.profiles?.full_name && <span>👤 {t.profiles.full_name}</span>}
                      {t.due_date && (
                        <span className={isOverdue ? 'text-destructive font-medium' : ''}>
                          📅 {format(new Date(t.due_date), 'dd MMM')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Select value={t.status} onValueChange={(s) => updateTaskStatus.mutate({ id: t.id, status: s, title: t.title })}>
                      <SelectTrigger className={cn('h-6 text-[10px] px-2 border rounded-full w-auto min-w-[80px]', statusCfg?.color)}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(TASK_STATUSES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <button
                      onClick={() => setExpandedTaskId(commentsExpanded ? null : t.id)}
                      className="text-muted-foreground hover:text-primary ml-1"
                      title="Comments"
                    >
                      <MessageCircle size={11} />
                    </button>
                    {isAdmin && (
                      <button onClick={() => deleteTask.mutate(t.id)} className="text-muted-foreground hover:text-destructive ml-0.5">
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
                {commentsExpanded && <TaskComments taskId={t.id} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ── Team Members Panel ────────────────────────────────────────────────────────

const TeamMembersPanel: React.FC<{ team: any; isAdmin: boolean }> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const [addUserId, setAddUserId] = useState('');
  const [addRole, setAddRole] = useState('member');

  const { data: members = [] } = useQuery({
    queryKey: ['team-members', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_members')
        .select('*, profiles(full_name, user_id, occupation)')
        .eq('team_id', team.id);
      return data ?? [];
    },
  });

  const { data: villageUsers = [] } = useQuery({
    queryKey: ['village-users', currentVillage?.id],
    enabled: isAdmin && !!currentVillage,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('profiles')
        .select('user_id, full_name, occupation')
        .eq('village_id', currentVillage!.id)
        .eq('status', 'active');
      return data ?? [];
    },
  });

  const memberIds = new Set(members.map((m: any) => m.user_id));
  const nonMembers = villageUsers.filter((u: any) => !memberIds.has(u.user_id));

  const addMember = useMutation({
    mutationFn: async () => {
      if (!addUserId) throw new Error('Select a user');
      const { error } = await (supabase as any).from('team_members').insert({
        team_id: team.id, user_id: addUserId, role_in_team: addRole,
      });
      if (error) throw error;
      const name = villageUsers.find((u: any) => u.user_id === addUserId)?.full_name;
      await logActivity(team.id, user!.id, 'member_added', name);
    },
    onSuccess: () => {
      setAddUserId(''); setAddRole('member');
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
      toast.success('Member added!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeMember = useMutation({
    mutationFn: async ({ memberId, name }: { memberId: string; name: string }) => {
      const { error } = await (supabase as any).from('team_members').delete().eq('id', memberId);
      if (error) throw error;
      await logActivity(team.id, user!.id, 'member_removed', name);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
    },
  });

  const roleIcon = (role: string) => {
    if (role === 'leader') return <Crown size={11} className="text-warning" />;
    if (role === 'co-leader') return <Shield size={11} className="text-info" />;
    return <UserIcon size={11} className="text-muted-foreground" />;
  };

  return (
    <div className="mt-3 pt-3 border-t border-border space-y-2">
      <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
        <Users size={12} /> Members ({members.length})
      </h5>
      <div className="flex flex-wrap gap-2">
        {members.map((m: any) => (
          <div key={m.id} className="flex items-center gap-1.5 bg-muted rounded-full px-2.5 py-1 text-xs">
            <Avatar className="w-5 h-5 flex-shrink-0">
              <AvatarFallback className="text-[9px] bg-primary/15 text-primary font-bold">
                {m.profiles?.full_name?.charAt(0)}
              </AvatarFallback>
            </Avatar>
            {roleIcon(m.role_in_team)}
            <span className="text-foreground font-medium">{m.profiles?.full_name}</span>
            <span className="text-muted-foreground capitalize">({m.role_in_team})</span>
            {isAdmin && (
              <button
                onClick={() => removeMember.mutate({ memberId: m.id, name: m.profiles?.full_name })}
                className="text-muted-foreground hover:text-destructive ml-0.5"
              >
                <X size={10} />
              </button>
            )}
          </div>
        ))}
      </div>
      {isAdmin && nonMembers.length > 0 && (
        <div className="flex gap-2">
          <Select value={addUserId} onValueChange={setAddUserId}>
            <SelectTrigger className="h-7 text-xs flex-1"><SelectValue placeholder="Add member…" /></SelectTrigger>
            <SelectContent>
              {nonMembers.map((u: any) => (
                <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={addRole} onValueChange={setAddRole}>
            <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ROLE_IN_TEAM.map(r => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" className="h-7 text-xs btn-primary-gradient px-3" onClick={() => addMember.mutate()} disabled={!addUserId || addMember.isPending}>
            <UserPlus size={12} />
          </Button>
        </div>
      )}
    </div>
  );
};

// ── Restricted Admin Panel ────────────────────────────────────────────────────

const SuperAdminPanel: React.FC<{ team: any }> = ({ team }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferTo, setTransferTo] = useState('');

  const { data: members = [] } = useQuery({
    queryKey: ['team-members', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_members')
        .select('*, profiles(full_name, user_id)')
        .eq('team_id', team.id);
      return data ?? [];
    },
  });

  const toggleActive = useMutation({
    mutationFn: async () => {
      const newState = !team.is_active;
      const { error } = await (supabase as any).from('teams').update({ is_active: newState }).eq('id', team.id);
      if (error) throw error;
      await logActivity(team.id, user!.id, newState ? 'team_activated' : 'team_deactivated');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
      toast.success(`Team ${team.is_active ? 'deactivated' : 'activated'}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const transferOwnership = useMutation({
    mutationFn: async () => {
      if (!transferTo) throw new Error('Select a member');
      const { error } = await (supabase as any).from('teams').update({ owned_by: transferTo }).eq('id', team.id);
      if (error) throw error;
      const name = members.find((m: any) => m.user_id === transferTo)?.profiles?.full_name;
      await logActivity(team.id, user!.id, 'ownership_transferred', name);
    },
    onSuccess: () => {
      setShowTransfer(false); setTransferTo('');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] });
      toast.success('Ownership transferred!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-3 pt-3 border-t border-dashed border-border space-y-2">
      <h5 className="text-xs font-semibold text-destructive/80 uppercase tracking-wide flex items-center gap-1">
        <Shield size={12} /> Admin Controls
      </h5>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          onClick={() => toggleActive.mutate()}
          disabled={toggleActive.isPending}
        >
          {team.is_active
            ? <><ToggleRight size={12} className="mr-1 text-success" /> Deactivate team</>
            : <><ToggleLeft size={12} className="mr-1 text-muted-foreground" /> Activate team</>}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowTransfer(v => !v)}>
          <ArrowRightLeft size={12} className="mr-1" /> Transfer ownership
        </Button>
      </div>
      {showTransfer && (
        <div className="flex gap-2">
          <Select value={transferTo} onValueChange={setTransferTo}>
            <SelectTrigger className="h-7 text-xs flex-1"><SelectValue placeholder="Select new owner…" /></SelectTrigger>
            <SelectContent>
              {members.map((m: any) => (
                <SelectItem key={m.user_id} value={m.user_id}>{m.profiles?.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" className="h-7 text-xs btn-primary-gradient" onClick={() => transferOwnership.mutate()} disabled={!transferTo || transferOwnership.isPending}>
            Confirm
          </Button>
        </div>
      )}
    </div>
  );
};

// ── Team Card ─────────────────────────────────────────────────────────────────

const CATEGORY_EMOJI: Record<string, string> = {
  'Youth Team': '🏃', 'Temple Committee': '⛪', 'Festival Organizing': '🎉',
  'Water Management': '💧', 'Agriculture': '🌾', 'Education': '📚',
};

const TeamCard: React.FC<{ team: any; isAdmin: boolean; isSuperAdmin: boolean; onDelete: () => void; onPin: () => void }> = ({
  team, isAdmin, isSuperAdmin, onDelete, onPin,
}) => {
  const [activePanel, setActivePanel] = useState<'members' | 'tasks' | 'chat' | 'activity' | 'admin' | null>(null);
  const ownerName = team.profiles?.full_name ?? 'Village admin';
  const togglePanel = (panel: NonNullable<typeof activePanel>) => {
    setActivePanel(current => current === panel ? null : panel);
  };
  const actionButton = (
    panel: NonNullable<typeof activePanel>,
    icon: React.ReactNode,
    label: string,
    danger = false
  ) => {
    const active = activePanel === panel;
    return (
      <button
        type="button"
        onClick={() => togglePanel(panel)}
        className={cn(
          'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
          active
            ? danger
              ? 'border-destructive bg-destructive text-destructive-foreground'
              : 'border-primary bg-primary text-primary-foreground'
            : danger
              ? 'border-destructive/25 text-destructive hover:bg-destructive/10'
              : 'border-border bg-background text-foreground hover:bg-muted'
        )}
      >
        {icon}
        {label}
        {active ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>
    );
  };

  return (
    <div className={cn('vcp-card p-5 transition-all', team.is_pinned && 'ring-1 ring-primary/30', !team.is_active && 'opacity-60')}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center text-xl">
            {CATEGORY_EMOJI[team.category] ?? '👥'}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h4 className="font-semibold text-foreground">{team.name}</h4>
              {team.is_pinned && <Pin size={12} className="text-primary" />}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-xs bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full border border-border">
                {team.category}
              </span>
              {!team.is_active && (
                <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">Inactive</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <button onClick={onPin} className="p-1 text-muted-foreground hover:text-primary transition-colors" title={team.is_pinned ? 'Unpin' : 'Pin to top'}>
              {team.is_pinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
          )}
          {isAdmin && (
            <button onClick={onDelete} className="p-1 text-muted-foreground hover:text-destructive transition-colors">
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {team.description && (
        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{team.description}</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-3 sm:flex sm:flex-wrap">
        {actionButton('members', <Users size={14} />, 'Members')}
        {actionButton('tasks', <ListTodo size={14} />, 'Tasks')}
        {actionButton('chat', <MessageCircle size={14} />, 'Chat')}
        {actionButton('activity', <Activity size={14} />, 'Activity')}
        {isSuperAdmin && actionButton('admin', <Shield size={14} />, 'Admin', true)}
      </div>

      {activePanel && (
        <div className="mt-4 rounded-xl border border-border bg-muted/20 p-4">
          {activePanel === 'members' && <TeamMembersPanel team={team} isAdmin={isAdmin} />}
          {activePanel === 'chat' && <TeamChatPanel team={{ id: team.id, name: team.name }} isAdmin={isAdmin} />}
          {activePanel === 'tasks' && <TeamTasksPanel team={team} isAdmin={isAdmin} />}
          {activePanel === 'activity' && <TeamActivityLog teamId={team.id} />}
          {activePanel === 'admin' && <SuperAdminPanel team={team} />}
        </div>
      )}
    </div>
  );
};

// ── Main Teams Page ───────────────────────────────────────────────────────────

const TeamsPage: React.FC = () => {
  const { user, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();

  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';
  const isSuperAdmin = role === 'super_admin';

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const deferredSearch = useDeferredValue(search);

  const { data: teams = [], isLoading } = useQuery({
    queryKey: ['teams', currentVillage?.id],
    enabled: !!currentVillage,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('teams')
        .select('*, profiles!teams_created_by_fkey(full_name)')
        .eq('village_id', currentVillage!.id)
        // Pinned teams appear first, then by creation date
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const createTeam = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Team name required');
      const { error } = await (supabase as any).from('teams').insert({
        village_id: currentVillage!.id, name, description: description || null,
        category, created_by: user!.id, is_active: true, is_pinned: false,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setShowForm(false); setName(''); setDescription(''); setCategory('General');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Team created!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteTeam = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('teams').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Team deleted');
    },
  });

  const togglePin = useMutation({
    mutationFn: async ({ id, pinned, teamName }: { id: string; pinned: boolean; teamName: string }) => {
      const { error } = await (supabase as any).from('teams').update({ is_pinned: !pinned }).eq('id', id);
      if (error) throw error;
      await logActivity(id, user!.id, pinned ? 'team_unpinned' : 'team_pinned', teamName);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.invalidateQueries({ queryKey: ['team-activity'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const activeTeams   = teams.filter((t: any) => t.is_active);
  const inactiveTeams = teams.filter((t: any) => !t.is_active);
  const filteredTeams = teams.filter((team: any) => {
    const haystack = `${team.name} ${team.description ?? ''} ${team.category}`.toLowerCase();
    const matchesSearch = !deferredSearch.trim() || haystack.includes(deferredSearch.trim().toLowerCase());
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && team.is_active) ||
      (statusFilter === 'inactive' && !team.is_active);
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
            <Users size={20} className="text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Teams / బృందాలు</h1>
            <p className="text-xs text-muted-foreground">
              {activeTeams.length} active{inactiveTeams.length > 0 ? `, ${inactiveTeams.length} inactive` : ''}
            </p>
          </div>
        </div>
        {isAdmin && (
          <Button size="sm" className="btn-primary-gradient" onClick={() => setShowForm(!showForm)}>
            {showForm ? <X size={14} className="mr-1" /> : <Plus size={14} className="mr-1" />}
            {showForm ? 'Cancel' : 'New team'}
          </Button>
        )}
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <Input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search teams by name, description, or category..."
        />
        <Select value={statusFilter} onValueChange={(value: 'all' | 'active' | 'inactive') => setStatusFilter(value)}>
          <SelectTrigger className="sm:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All teams</SelectItem>
            <SelectItem value="active">Active only</SelectItem>
            <SelectItem value="inactive">Inactive only</SelectItem>
          </SelectContent>
        </Select>
        <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          Showing <span className="font-semibold text-foreground">{filteredTeams.length}</span> of {teams.length}
        </div>
      </div>

      {/* Create form */}
      {showForm && isAdmin && (
        <div className="vcp-card p-5 mb-5 animate-fade-in-up">
          <h3 className="font-semibold text-foreground mb-4">Create new team</h3>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">Team name *</Label>
                <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Youth Volunteers" className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{TEAM_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-sm">Description</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Team purpose and goals…" className="mt-1 resize-none" rows={2} />
            </div>
            <Button className="btn-primary-gradient w-full" onClick={() => createTeam.mutate()} disabled={createTeam.isPending}>
              {createTeam.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Create team
            </Button>
          </div>
        </div>
      )}

      {/* Teams list */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : teams.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">👥</div>
          <p className="font-medium text-foreground">No teams yet</p>
          <p className="text-sm text-muted-foreground mt-1">Create your first village team!</p>
        </div>
      ) : filteredTeams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
          <p className="font-medium text-foreground">No teams match this filter</p>
          <p className="mt-1 text-sm text-muted-foreground">Try another search or switch the status filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTeams.map((team: any) => (
            <TeamCard
              key={team.id}
              team={team}
              isAdmin={isAdmin}
              isSuperAdmin={isSuperAdmin}
              onDelete={() => deleteTeam.mutate(team.id)}
              onPin={() => togglePin.mutate({ id: team.id, pinned: team.is_pinned, teamName: team.name })}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default TeamsPage;
