import React, { useDeferredValue, useRef, useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  Users, Plus, X, Loader2, Trash2, UserPlus, CheckCircle2, Clock, Circle,
  ChevronDown, ChevronUp, ListTodo, Crown, Shield, User as UserIcon, AlertCircle,
  Pin, PinOff, MessageCircle, Send, Activity, Download, CheckCheck,
  ToggleLeft, ToggleRight, ArrowRightLeft, Image as ImageIcon, Video,
  Megaphone, BarChart2, Lock, Globe, Eye, EyeOff, Upload, FileImage,
  Bell, Flame, Vote, UserCheck, UserX, Filter, SortAsc, RefreshCw,
  ChevronLeft, ChevronRight, ZoomIn, Play, Pause
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { downloadBlob } from '@/lib/download';
import { format, formatDistanceToNow, isPast, isToday } from 'date-fns';
import { cn, optimizeCloudinaryUrl } from '@/lib/utils';
import TeamChatPanel from '@/components/teams/TeamChatPanel';
import { uploadFile } from '@/services/storageService';

// ── Constants ────────────────────────────────────────────────────────────────

const TEAM_CATEGORIES = [
  'Youth Team', 'Village Development', 'Temple Committee',
  'Festival Organizing', 'Water Management', 'Agriculture',
  'Education', 'Health & Sanitation', 'General'
];

const CATEGORY_GRADIENT: Record<string, string> = {
  'Youth Team':         'from-orange-500/20 to-red-500/20',
  'Village Development':'from-emerald-500/20 to-teal-500/20',
  'Temple Committee':   'from-amber-500/20 to-yellow-500/20',
  'Festival Organizing':'from-purple-500/20 to-pink-500/20',
  'Water Management':   'from-blue-500/20 to-cyan-500/20',
  'Agriculture':        'from-green-600/20 to-lime-500/20',
  'Education':          'from-indigo-500/20 to-blue-500/20',
  'Health & Sanitation':'from-rose-500/20 to-pink-500/20',
  'General':            'from-gray-500/20 to-slate-500/20',
};

const CATEGORY_EMOJI: Record<string, string> = {
  'Youth Team': '🏃', 'Temple Committee': '⛪', 'Festival Organizing': '🎉',
  'Water Management': '💧', 'Agriculture': '🌾', 'Education': '📚',
  'Health & Sanitation': '🏥', 'Village Development': '🏗️', 'General': '👥',
};

const TASK_STATUSES = {
  pending:     { label: 'Pending',     color: 'bg-muted text-muted-foreground border-border',         icon: <Circle size={12} /> },
  in_progress: { label: 'In Progress', color: 'bg-blue-500/15 text-blue-700 border-blue-500/30',      icon: <Clock size={12} /> },
  completed:   { label: 'Completed',   color: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30', icon: <CheckCircle2 size={12} /> },
  blocked:     { label: 'Blocked',     color: 'bg-red-500/15 text-red-700 border-red-500/30',         icon: <AlertCircle size={12} /> },
};

const PRIORITY_CONFIG = {
  low:    { label: 'Low',    color: 'text-muted-foreground', dot: 'bg-slate-400' },
  medium: { label: 'Medium', color: 'text-amber-600',        dot: 'bg-amber-400' },
  high:   { label: 'High',   color: 'text-red-600',          dot: 'bg-red-500' },
};

const PRIVACY_CONFIG = {
  public:  { label: 'Public',  icon: <Globe size={11} />,   color: 'text-emerald-600 bg-emerald-500/10' },
  private: { label: 'Private', icon: <Lock size={11} />,    color: 'text-amber-600 bg-amber-500/10' },
  secret:  { label: 'Secret',  icon: <EyeOff size={11} />,  color: 'text-red-600 bg-red-500/10' },
};

const ROLE_IN_TEAM = ['leader', 'co-leader', 'member'];

// ── Helpers ──────────────────────────────────────────────────────────────────

async function logActivity(teamId: string, actorId: string | null | undefined, action: string, targetLabel?: string) {
  try {
    if (!actorId) return;
    await (supabase as any).from('team_activity_log').insert({
      team_id: teamId, actor_id: actorId, action, target_label: targetLabel ?? null,
    });
  } catch { /* silently ignore */ }
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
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
    onSuccess: () => { setText(''); queryClient.invalidateQueries({ queryKey: ['task-comments', taskId] }); },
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
            <span className="text-muted-foreground/60 ml-1">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</span>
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

// ── Media Lightbox ────────────────────────────────────────────────────────────

const MediaLightbox: React.FC<{ items: any[]; initialIndex: number; onClose: () => void }> = ({ items, initialIndex, onClose }) => {
  const [idx, setIdx] = useState(initialIndex);
  const item = items[idx];

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/95 flex flex-col items-center justify-center"
      onClick={onClose}
    >
      <button
        className="absolute top-4 right-4 text-white/70 hover:text-white"
        onClick={onClose}
      >
        <X size={24} />
      </button>
      <div className="flex items-center gap-4 w-full max-w-4xl px-4" onClick={e => e.stopPropagation()}>
        <button
          className="text-white/50 hover:text-white disabled:opacity-20"
          disabled={idx === 0}
          onClick={() => setIdx(i => i - 1)}
        >
          <ChevronLeft size={32} />
        </button>
        <div className="flex-1 flex flex-col items-center gap-3">
          {item?.media_type === 'video' ? (
            <video src={optimizeCloudinaryUrl(item.media_url)} className="max-h-[70vh] max-w-full rounded-xl" controls autoPlay />
          ) : (
            <img src={optimizeCloudinaryUrl(item.media_url)} alt={item.caption ?? ''} className="max-h-[70vh] max-w-full rounded-xl object-contain" />
          )}
          {item?.caption && <p className="text-white/80 text-sm text-center">{item.caption}</p>}
          <p className="text-white/50 text-xs">{idx + 1} / {items.length}</p>
        </div>
        <button
          className="text-white/50 hover:text-white disabled:opacity-20"
          disabled={idx === items.length - 1}
          onClick={() => setIdx(i => i + 1)}
        >
          <ChevronRight size={32} />
        </button>
      </div>
    </div>
  );
};

// ── Team Media Panel ──────────────────────────────────────────────────────────

const TeamMediaPanel: React.FC<{ team: any; isAdmin: boolean }> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const { data: mediaItems = [], isLoading } = useQuery({
    queryKey: ['team-media', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_media')
        .select('*, profiles(full_name, avatar_url)')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const uploadMedia = async (file: File) => {
    setUploading(true);
    try {
      const isVideo = file.type.startsWith('video/');
      const publicUrl = await uploadFile(file);

      const { error: insertErr } = await (supabase as any).from('team_media').insert({
        team_id: team.id,
        uploader_id: user!.id,
        media_url: publicUrl,
        media_type: isVideo ? 'video' : 'image',
        caption: caption.trim() || null,
        file_name: file.name,
        file_size: file.size,
      });
      if (insertErr) throw insertErr;

      setCaption('');
      queryClient.invalidateQueries({ queryKey: ['team-media', team.id] });
      toast.success(`${isVideo ? 'Video' : 'Image'} uploaded!`);
    } catch (err: any) {
      toast.error('Upload failed: ' + err.message);
    } finally {
      setUploading(false);
    }
  };

  const deleteMedia = useMutation({
    mutationFn: async (item: any) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Please sign in again.');
      const { data, error } = await supabase.functions.invoke('team-message-delete', {
        body: { mediaId: item.id },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-media', team.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const images = mediaItems.filter((m: any) => m.media_type === 'image');
  const videos = mediaItems.filter((m: any) => m.media_type === 'video');

  return (
    <div className="space-y-4">
      {/* Upload area */}
      <div className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-4 space-y-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
          className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) { uploadMedia(f); e.target.value = ''; } }}
        />
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
          >
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploading ? 'Uploading…' : 'Upload Photo / Video'}
          </button>
          <span className="text-xs text-muted-foreground">Max 50 MB · JPG, PNG, GIF, WebP, MP4, WebM</span>
        </div>
        <Input
          value={caption}
          onChange={e => setCaption(e.target.value)}
          placeholder="Add a caption (optional)…"
          className="h-8 text-sm"
          maxLength={200}
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>
      ) : mediaItems.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <FileImage size={32} className="mx-auto mb-2 opacity-40" />
          <p className="text-sm">No photos or videos yet</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Images grid */}
          {images.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                <ImageIcon size={11} /> Photos ({images.length})
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {images.map((item: any, i: number) => (
                  <div key={item.id} className="group relative aspect-square rounded-lg overflow-hidden bg-muted">
                    <img
                      src={optimizeCloudinaryUrl(item.media_url)}
                      alt={item.caption ?? ''}
                      className="w-full h-full object-cover cursor-pointer transition-transform group-hover:scale-105"
                      onClick={() => setLightboxIdx(mediaItems.indexOf(item))}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                      <ZoomIn size={18} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                    {(isAdmin || item.uploader_id === user?.id) && (
                      <button
                        onClick={() => deleteMedia.mutate(item)}
                        className="absolute top-1 right-1 bg-black/60 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity text-white hover:text-red-400"
                      >
                        <X size={10} />
                      </button>
                    )}
                    {item.caption && (
                      <div className="absolute bottom-0 left-0 right-0 bg-black/50 px-1.5 py-1 text-[10px] text-white truncate opacity-0 group-hover:opacity-100 transition-opacity">
                        {item.caption}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Videos */}
          {videos.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                <Video size={11} /> Videos ({videos.length})
              </p>
              <div className="space-y-2">
                {videos.map((item: any) => (
                  <div key={item.id} className="group rounded-xl overflow-hidden border border-border bg-card">
                    <video
                      src={optimizeCloudinaryUrl(item.media_url)}
                      className="w-full max-h-48 object-contain bg-black"
                      controls
                      preload="metadata"
                      onError={(e) => { (e.currentTarget as HTMLVideoElement).style.display = 'none'; }}
                    />
                    <div className="flex items-center justify-between px-3 py-2">
                      <div>
                        {item.caption && <p className="text-xs font-medium text-foreground">{item.caption}</p>}
                        <p className="text-[10px] text-muted-foreground">
                          {item.profiles?.full_name} · {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
                          {item.file_size && <span> · {fmtSize(item.file_size)}</span>}
                        </p>
                      </div>
                      {(isAdmin || item.uploader_id === user?.id) && (
                        <button
                          onClick={() => deleteMedia.mutate(item)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {lightboxIdx !== null && (
        <MediaLightbox items={mediaItems} initialIndex={lightboxIdx} onClose={() => setLightboxIdx(null)} />
      )}
    </div>
  );
};

// ── Team Announcements Panel ──────────────────────────────────────────────────

const TeamAnnouncementsPanel: React.FC<{ team: any; isAdmin: boolean }> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [content, setContent] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const { data: announcements = [], isLoading } = useQuery({
    queryKey: ['team-announcements', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_announcements')
        .select('*, profiles(full_name, avatar_url)')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const post = useMutation({
    mutationFn: async () => {
      if (!content.trim()) throw new Error('Content required');
      const { error } = await (supabase as any).from('team_announcements').insert({
        team_id: team.id, author_id: user!.id, content: content.trim(), is_urgent: isUrgent,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setContent(''); setIsUrgent(false); setShowForm(false);
      queryClient.invalidateQueries({ queryKey: ['team-announcements', team.id] });
      toast.success('Announcement posted!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('team_announcements').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-announcements', team.id] }),
  });

  return (
    <div className="space-y-3">
      {isAdmin && (
        <div className="space-y-2">
          <button
            onClick={() => setShowForm(v => !v)}
            className="flex items-center gap-1.5 text-xs text-primary hover:underline font-semibold"
          >
            {showForm ? <X size={12} /> : <Plus size={12} />}
            {showForm ? 'Cancel' : 'Post announcement'}
          </button>
          {showForm && (
            <div className="bg-muted/30 rounded-xl p-3 space-y-2">
              <Textarea
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Write an announcement…"
                className="text-sm resize-none"
                rows={3}
                maxLength={2000}
              />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input type="checkbox" checked={isUrgent} onChange={e => setIsUrgent(e.target.checked)} className="rounded" />
                  <Flame size={11} className={isUrgent ? 'text-red-500' : ''} />
                  Mark as urgent
                </label>
                <Button size="sm" className="btn-primary-gradient h-7 text-xs" onClick={() => post.mutate()} disabled={!content.trim() || post.isPending}>
                  {post.isPending && <Loader2 size={11} className="mr-1 animate-spin" />} Post
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-4"><Loader2 size={16} className="animate-spin text-primary" /></div>
      ) : announcements.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">No announcements yet.</p>
      ) : (
        <div className="space-y-2">
          {announcements.map((a: any) => (
            <div
              key={a.id}
              className={cn(
                'rounded-xl border p-3 text-sm leading-relaxed',
                a.is_urgent
                  ? 'border-red-500/40 bg-red-500/10'
                  : 'border-border bg-card'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  {a.is_urgent && <Flame size={14} className="text-red-500 flex-shrink-0 mt-0.5" />}
                  <div className="flex-1 min-w-0">
                    <p className={cn('text-foreground', a.is_urgent && 'font-semibold')}>{a.content}</p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {a.profiles?.full_name} · {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <button onClick={() => del.mutate(a.id)} className="text-muted-foreground hover:text-destructive flex-shrink-0">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Team Polls Panel ──────────────────────────────────────────────────────────

const TeamPollsPanel: React.FC<{ team: any; isAdmin: boolean }> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [endsAt, setEndsAt] = useState('');

  const { data: polls = [], isLoading } = useQuery({
    queryKey: ['team-polls', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_polls')
        .select('*, profiles(full_name), team_poll_votes(user_id, option_id)')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const createPoll = useMutation({
    mutationFn: async () => {
      const validOpts = options.filter(o => o.trim());
      if (!question.trim() || validOpts.length < 2) throw new Error('Need a question + at least 2 options');
      const { error } = await (supabase as any).from('team_polls').insert({
        team_id: team.id,
        author_id: user!.id,
        question: question.trim(),
        options: validOpts.map((text, i) => ({ id: `opt_${i}`, text })),
        ends_at: endsAt || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setShowForm(false); setQuestion(''); setOptions(['', '']); setEndsAt('');
      queryClient.invalidateQueries({ queryKey: ['team-polls', team.id] });
      toast.success('Poll created!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const vote = useMutation({
    mutationFn: async ({ pollId, optionId }: { pollId: string; optionId: string }) => {
      // Delete existing vote first (change vote)
      await (supabase as any).from('team_poll_votes').delete().eq('poll_id', pollId).eq('user_id', user!.id);
      const { error } = await (supabase as any).from('team_poll_votes').insert({
        poll_id: pollId, user_id: user!.id, option_id: optionId,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-polls', team.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const closePoll = useMutation({
    mutationFn: async (pollId: string) => {
      const { error } = await (supabase as any).from('team_polls').update({ is_closed: true }).eq('id', pollId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-polls', team.id] }),
  });

  const deletePoll = useMutation({
    mutationFn: async (pollId: string) => {
      const { error } = await (supabase as any).from('team_polls').delete().eq('id', pollId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-polls', team.id] }),
  });

  return (
    <div className="space-y-3">
      {isAdmin && (
        <div className="space-y-2">
          <button onClick={() => setShowForm(v => !v)} className="flex items-center gap-1.5 text-xs text-primary hover:underline font-semibold">
            {showForm ? <X size={12} /> : <Plus size={12} />}
            {showForm ? 'Cancel' : 'Create poll'}
          </button>
          {showForm && (
            <div className="bg-muted/30 rounded-xl p-3 space-y-2">
              <Input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Poll question…" className="text-sm h-8" maxLength={500} />
              {options.map((opt, i) => (
                <div key={i} className="flex gap-2">
                  <Input value={opt} onChange={e => { const n = [...options]; n[i] = e.target.value; setOptions(n); }} placeholder={`Option ${i + 1}`} className="text-xs h-7 flex-1" />
                  {options.length > 2 && (
                    <button onClick={() => setOptions(o => o.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive"><X size={12} /></button>
                  )}
                </div>
              ))}
              {options.length < 4 && (
                <button onClick={() => setOptions(o => [...o, ''])} className="text-xs text-primary hover:underline flex items-center gap-1"><Plus size={10} /> Add option</button>
              )}
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted-foreground shrink-0">Ends at:</label>
                <Input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} className="h-7 text-xs" />
              </div>
              <Button size="sm" className="btn-primary-gradient h-7 text-xs w-full" onClick={() => createPoll.mutate()} disabled={createPoll.isPending}>
                {createPoll.isPending && <Loader2 size={11} className="mr-1 animate-spin" />} Create poll
              </Button>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-4"><Loader2 size={16} className="animate-spin text-primary" /></div>
      ) : polls.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">No polls yet.</p>
      ) : (
        <div className="space-y-3">
          {polls.map((poll: any) => {
            const votes = poll.team_poll_votes ?? [];
            const totalVotes = votes.length;
            const myVote = votes.find((v: any) => v.user_id === user?.id)?.option_id ?? null;
            const isClosed = poll.is_closed || (poll.ends_at && isPast(new Date(poll.ends_at)));
            const opts = poll.options as { id: string; text: string }[];

            return (
              <div key={poll.id} className={cn('rounded-xl border p-3 space-y-2', isClosed ? 'opacity-70 border-border' : 'border-primary/30 bg-primary/5')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-foreground">{poll.question}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {poll.profiles?.full_name} · {totalVotes} vote{totalVotes !== 1 ? 's' : ''}
                      {poll.ends_at && !isClosed && ` · ends ${formatDistanceToNow(new Date(poll.ends_at), { addSuffix: true })}`}
                      {isClosed && ' · Closed'}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {!isClosed && <button onClick={() => closePoll.mutate(poll.id)} className="text-[10px] text-muted-foreground hover:text-foreground border border-border rounded px-1.5 py-0.5">Close</button>}
                      <button onClick={() => deletePoll.mutate(poll.id)} className="text-muted-foreground hover:text-destructive"><Trash2 size={11} /></button>
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  {opts.map(opt => {
                    const cnt = votes.filter((v: any) => v.option_id === opt.id).length;
                    const pct = totalVotes > 0 ? Math.round((cnt / totalVotes) * 100) : 0;
                    const isMyVote = myVote === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => !isClosed && vote.mutate({ pollId: poll.id, optionId: opt.id })}
                        disabled={isClosed}
                        className={cn(
                          'w-full text-left rounded-lg border px-3 py-2 text-xs transition-colors relative overflow-hidden',
                          isMyVote ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:border-primary/50 hover:bg-muted/60',
                          isClosed && 'cursor-default'
                        )}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-primary/15 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative flex items-center justify-between">
                          <span>{opt.text} {isMyVote && '✓'}</span>
                          <span className="text-muted-foreground">{pct}% ({cnt})</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ── Join Requests Panel ───────────────────────────────────────────────────────

const JoinRequestsPanel: React.FC<{ team: any }> = ({ team }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ['team-join-requests', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_join_requests')
        .select('*, profiles(full_name, avatar_url)')
        .eq('team_id', team.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      return data ?? [];
    },
  });

  const review = useMutation({
    mutationFn: async ({ id, status, userId }: { id: string; status: 'approved' | 'denied'; userId: string }) => {
      const { error } = await (supabase as any).from('team_join_requests').update({
        status, reviewed_by: user!.id, reviewed_at: new Date().toISOString(),
      }).eq('id', id);
      if (error) throw error;

      if (status === 'approved') {
        await (supabase as any).from('team_members').insert({
          team_id: team.id, user_id: userId, role_in_team: 'member',
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-join-requests', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      toast.success('Request reviewed!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="flex justify-center py-4"><Loader2 size={16} className="animate-spin text-primary" /></div>;
  if (requests.length === 0) return <p className="text-xs text-muted-foreground text-center py-4">No pending join requests.</p>;

  return (
    <div className="space-y-2">
      {requests.map((req: any) => (
        <div key={req.id} className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5">
          <Avatar className="w-8 h-8 flex-shrink-0">
            <AvatarImage src={req.profiles?.avatar_url} />
            <AvatarFallback className="text-xs bg-primary/10 text-primary font-bold">
              {req.profiles?.full_name?.charAt(0)}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground">{req.profiles?.full_name}</p>
            {req.message && <p className="text-xs text-muted-foreground truncate">{req.message}</p>}
            <p className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(req.created_at), { addSuffix: true })}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              onClick={() => review.mutate({ id: req.id, status: 'approved', userId: req.user_id })}
              className="flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2.5 py-1 text-[10px] font-bold hover:bg-emerald-500 transition-colors"
            >
              <UserCheck size={10} /> Accept
            </button>
            <button
              onClick={() => review.mutate({ id: req.id, status: 'denied', userId: req.user_id })}
              className="flex items-center gap-1 rounded-full border border-red-500/40 text-red-600 px-2.5 py-1 text-[10px] font-bold hover:bg-red-500/10 transition-colors"
            >
              <UserX size={10} /> Deny
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};

// ── Team Activity Log ─────────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
  member_added: '👤 Member added', member_removed: '👤 Member removed',
  task_created: '📝 Task created', task_completed: '✅ Task completed',
  team_pinned: '📌 Team pinned', team_unpinned: '📌 Team unpinned',
  team_deactivated: '🔴 Team deactivated', team_activated: '🟢 Team activated',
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
        .limit(25);
      return data ?? [];
    },
  });

  return (
    <div className="space-y-2">
      {isLoading ? <Loader2 size={14} className="animate-spin text-primary" /> :
       logs.length === 0 ? <p className="text-xs text-muted-foreground">No activity yet.</p> : (
        <div className="space-y-1 max-h-64 overflow-y-auto">
          {logs.map((l: any) => (
            <div key={l.id} className="flex items-center justify-between text-[11px] py-1 border-b border-border/30 last:border-0">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">{ACTION_LABELS[l.action] ?? l.action}</span>
                {l.target_label && <span className="font-medium text-foreground">— {l.target_label}</span>}
              </div>
              <div className="text-right flex-shrink-0 ml-2">
                {l.profiles?.full_name && <p className="text-muted-foreground/70">{l.profiles.full_name}</p>}
                <p className="text-muted-foreground/50">{format(new Date(l.created_at), 'dd MMM, HH:mm')}</p>
              </div>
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
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'created' | 'due' | 'priority'>('created');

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
      const { data } = await (supabase as any).from('team_members').select('*, profiles(full_name, user_id)').eq('team_id', team.id);
      return data ?? [];
    },
  });

  const completedCount = tasks.filter((t: any) => t.status === 'completed').length;
  const overdueCount = tasks.filter((t: any) => t.due_date && t.status !== 'completed' && isPast(new Date(t.due_date)) && !isToday(new Date(t.due_date))).length;
  const progressPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const filteredTasks = useMemo(() => {
    let t = tasks.filter((task: any) => statusFilter === 'all' || task.status === statusFilter);
    if (sortBy === 'due') t = [...t].sort((a: any, b: any) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
    if (sortBy === 'priority') {
      const order = { high: 0, medium: 1, low: 2 };
      t = [...t].sort((a: any, b: any) => (order[a.priority as keyof typeof order] ?? 1) - (order[b.priority as keyof typeof order] ?? 1));
    }
    return t;
  }, [tasks, statusFilter, sortBy]);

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

  const markAllComplete = useMutation({
    mutationFn: async () => {
      const pending = tasks.filter((t: any) => t.status !== 'completed').map((t: any) => t.id);
      if (!pending.length) return;
      const { error } = await (supabase as any).from('team_tasks').update({ status: 'completed' }).in('id', pending);
      if (error) throw error;
      await logActivity(team.id, user!.id, 'task_completed', `All ${pending.length} tasks`);
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] }); toast.success('All tasks marked complete!'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportTasks = async () => {
    const header = 'Title,Status,Priority,Assigned To,Due Date\n';
    const rows = tasks.map((t: any) => `"${t.title}","${t.status}","${t.priority}","${t.profiles?.full_name ?? ''}","${t.due_date ?? ''}"`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    await downloadBlob(blob, `${team.name.replace(/\s+/g, '_')}_tasks.csv`);
  };

  return (
    <div className="space-y-3">
      {/* Stats row */}
      {tasks.length > 0 && (
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'Total', value: tasks.length, color: 'text-foreground' },
            { label: 'Done', value: completedCount, color: 'text-emerald-600' },
            { label: 'Overdue', value: overdueCount, color: overdueCount > 0 ? 'text-red-600' : 'text-muted-foreground' },
            { label: 'Progress', value: `${progressPct}%`, color: 'text-primary' },
          ].map(s => (
            <div key={s.label} className="rounded-lg bg-muted/40 px-2 py-1.5 text-center">
              <p className={cn('text-sm font-bold', s.color)}>{s.value}</p>
              <p className="text-[9px] text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {tasks.length > 0 && <Progress value={progressPct} className="h-1.5" />}

      {overdueCount > 0 && (
        <div className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-700">
          <AlertCircle size={12} /> {overdueCount} overdue task{overdueCount !== 1 ? 's' : ''} — please action!
        </div>
      )}

      {/* Filters + actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-7 text-xs w-32"><Filter size={10} className="mr-1" /><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {Object.entries(TASK_STATUSES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
          <SelectTrigger className="h-7 text-xs w-28"><SortAsc size={10} className="mr-1" /><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="created">By date</SelectItem>
            <SelectItem value="due">By due date</SelectItem>
            <SelectItem value="priority">By priority</SelectItem>
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          {isAdmin && tasks.some((t: any) => t.status !== 'completed') && (
            <button onClick={() => markAllComplete.mutate()} className="text-xs text-emerald-600 hover:underline flex items-center gap-1">
              <CheckCheck size={11} /> Complete all
            </button>
          )}
          {tasks.length > 0 && (
            <button onClick={exportTasks} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
              <Download size={11} /> CSV
            </button>
          )}
          {isAdmin && (
            <button onClick={() => setShowForm(v => !v)} className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold">
              {showForm ? <X size={11} /> : <Plus size={11} />}
              {showForm ? 'Cancel' : 'Add task'}
            </button>
          )}
        </div>
      </div>

      {/* Create form */}
      {showForm && (
        <div className="bg-muted/30 rounded-xl p-3 space-y-2 border border-border">
          <Input value={taskTitle} onChange={e => setTaskTitle(e.target.value)} placeholder="Task title…" className="text-sm h-8" />
          <Textarea value={taskDesc} onChange={e => setTaskDesc(e.target.value)} placeholder="Description (optional)" className="text-xs resize-none" rows={2} />
          <div className="grid grid-cols-2 gap-2">
            <Select value={taskPriority} onValueChange={setTaskPriority}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Priority" /></SelectTrigger>
              <SelectContent>{Object.entries(PRIORITY_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
            </Select>
            <Input type="date" value={taskDue} onChange={e => setTaskDue(e.target.value)} className="h-8 text-xs" />
          </div>
          <Select value={assignTo} onValueChange={setAssignTo}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Assign to member" /></SelectTrigger>
            <SelectContent>
              {members.map((m: any) => <SelectItem key={m.user_id} value={m.user_id}>{m.profiles?.full_name}</SelectItem>)}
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
      ) : filteredTasks.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-3">
          {tasks.length === 0 ? 'No tasks yet.' : 'No tasks match this filter.'}
        </p>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {filteredTasks.map((t: any) => {
            const statusCfg = TASK_STATUSES[t.status as keyof typeof TASK_STATUSES];
            const priorityCfg = PRIORITY_CONFIG[t.priority as keyof typeof PRIORITY_CONFIG];
            const isOverdue = t.due_date && t.status !== 'completed' && isPast(new Date(t.due_date)) && !isToday(new Date(t.due_date));
            const isDueToday = t.due_date && isToday(new Date(t.due_date)) && t.status !== 'completed';
            const daysLeft = t.due_date && t.status !== 'completed'
              ? Math.ceil((new Date(t.due_date).getTime() - Date.now()) / 86400000)
              : null;

            return (
              <div
                key={t.id}
                className={cn(
                  'bg-card rounded-xl border p-3 text-xs transition-all',
                  isOverdue ? 'border-red-500/50 bg-red-500/5' : 'border-border',
                )}
              >
                <div className="flex items-start gap-2">
                  {/* Priority dot */}
                  <div className={cn('w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0', priorityCfg?.dot ?? 'bg-slate-400')} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={cn('font-semibold', isOverdue ? 'text-red-600' : 'text-foreground')}>{t.title}</span>
                      {isOverdue && <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4">Overdue</Badge>}
                      {isDueToday && <Badge className="text-[9px] px-1 py-0 h-4 bg-amber-500/20 text-amber-700 border-amber-500/40">Due today</Badge>}
                      {daysLeft !== null && daysLeft > 0 && daysLeft <= 3 && (
                        <Badge className="text-[9px] px-1 py-0 h-4 bg-blue-500/15 text-blue-700 border-blue-500/30">{daysLeft}d left</Badge>
                      )}
                    </div>
                    {t.description && <p className="text-muted-foreground mt-0.5 line-clamp-1">{t.description}</p>}
                    <div className="flex items-center gap-2 mt-1 flex-wrap text-muted-foreground">
                      {t.profiles?.full_name && <span>👤 {t.profiles.full_name}</span>}
                      {t.due_date && (
                        <span className={isOverdue ? 'text-red-600 font-medium' : ''}>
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
                      onClick={() => setExpandedTaskId(expandedTaskId === t.id ? null : t.id)}
                      className={cn('ml-1', expandedTaskId === t.id ? 'text-primary' : 'text-muted-foreground hover:text-primary')}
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
                {expandedTaskId === t.id && <TaskComments taskId={t.id} />}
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
        .select('*, profiles(full_name, user_id, occupation, avatar_url)')
        .eq('team_id', team.id);
      return data ?? [];
    },
  });

  const { data: villageUsers = [] } = useQuery({
    queryKey: ['village-users', currentVillage?.id],
    enabled: isAdmin && !!currentVillage,
    queryFn: async () => {
      const { data } = await (supabase as any).from('profiles').select('user_id, full_name, occupation').eq('village_id', currentVillage!.id).eq('status', 'active');
      return data ?? [];
    },
  });

  const memberIds = new Set(members.map((m: any) => m.user_id));
  const nonMembers = villageUsers.filter((u: any) => !memberIds.has(u.user_id));

  const addMember = useMutation({
    mutationFn: async () => {
      if (!addUserId) throw new Error('Select a user');
      const { error } = await (supabase as any).from('team_members').insert({ team_id: team.id, user_id: addUserId, role_in_team: addRole });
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
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['team-members', team.id] }); queryClient.invalidateQueries({ queryKey: ['team-activity', team.id] }); },
  });

  const updateRole = useMutation({
    mutationFn: async ({ memberId, role }: { memberId: string; role: string }) => {
      const { error } = await (supabase as any).from('team_members').update({ role_in_team: role }).eq('id', memberId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-members', team.id] }),
  });

  const roleIcon = (role: string) => {
    if (role === 'leader') return <Crown size={11} className="text-amber-500" />;
    if (role === 'co-leader') return <Shield size={11} className="text-blue-500" />;
    return <UserIcon size={11} className="text-muted-foreground" />;
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {members.map((m: any) => (
          <div key={m.id} className="flex items-center gap-3 rounded-xl bg-muted/30 px-3 py-2.5 border border-border">
            <Avatar className="w-8 h-8 flex-shrink-0">
              <AvatarImage src={m.profiles?.avatar_url} />
              <AvatarFallback className="text-xs bg-primary/10 text-primary font-bold">
                {m.profiles?.full_name?.charAt(0)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                {roleIcon(m.role_in_team)}
                <span className="text-sm font-medium text-foreground">{m.profiles?.full_name}</span>
              </div>
              {m.profiles?.occupation && <p className="text-[10px] text-muted-foreground">{m.profiles.occupation}</p>}
            </div>
            {isAdmin && (
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Select value={m.role_in_team} onValueChange={(role) => updateRole.mutate({ memberId: m.id, role })}>
                  <SelectTrigger className="h-6 text-[10px] w-24 border-border"><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLE_IN_TEAM.map(r => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}</SelectContent>
                </Select>
                {m.user_id !== user?.id && (
                  <button onClick={() => removeMember.mutate({ memberId: m.id, name: m.profiles?.full_name })} className="text-muted-foreground hover:text-destructive">
                    <X size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {isAdmin && nonMembers.length > 0 && (
        <div className="flex gap-2">
          <Select value={addUserId} onValueChange={setAddUserId}>
            <SelectTrigger className="h-7 text-xs flex-1"><SelectValue placeholder="Add member…" /></SelectTrigger>
            <SelectContent>{nonMembers.map((u: any) => <SelectItem key={u.user_id} value={u.user_id}>{u.full_name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={addRole} onValueChange={setAddRole}>
            <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
            <SelectContent>{ROLE_IN_TEAM.map(r => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" className="h-7 text-xs btn-primary-gradient px-3" onClick={() => addMember.mutate()} disabled={!addUserId || addMember.isPending}>
            <UserPlus size={12} />
          </Button>
        </div>
      )}
    </div>
  );
};

// ── Super Admin Panel ─────────────────────────────────────────────────────────

const SuperAdminPanel: React.FC<{ team: any }> = ({ team }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferTo, setTransferTo] = useState('');
  const [privacy, setPrivacy] = useState<string>(team.privacy ?? 'public');

  const { data: members = [] } = useQuery({
    queryKey: ['team-members', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any).from('team_members').select('*, profiles(full_name, user_id)').eq('team_id', team.id);
      return data ?? [];
    },
  });

  const toggleActive = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).from('teams').update({ is_active: !team.is_active }).eq('id', team.id);
      if (error) throw error;
      await logActivity(team.id, user!.id, team.is_active ? 'team_deactivated' : 'team_activated');
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['teams'] }); toast.success(`Team ${team.is_active ? 'deactivated' : 'activated'}`); },
    onError: (e: Error) => toast.error(e.message),
  });

  const updatePrivacy = useMutation({
    mutationFn: async (p: string) => {
      const { error } = await (supabase as any).from('teams').update({ privacy: p }).eq('id', team.id);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['teams'] }); toast.success('Privacy updated!'); },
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
    onSuccess: () => { setShowTransfer(false); setTransferTo(''); queryClient.invalidateQueries({ queryKey: ['teams'] }); toast.success('Ownership transferred!'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      {/* Privacy settings */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1"><Lock size={11} /> Privacy Setting</p>
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(PRIVACY_CONFIG).map(([key, cfg]) => (
            <button
              key={key}
              onClick={() => { setPrivacy(key); updatePrivacy.mutate(key); }}
              className={cn(
                'rounded-lg border px-2 py-2 text-xs font-semibold transition-colors flex flex-col items-center gap-1',
                privacy === key ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted'
              )}
            >
              {cfg.icon}
              {cfg.label}
            </button>
          ))}
        </div>
        <div className="mt-2 text-[10px] text-muted-foreground">
          {privacy === 'public' && '🌍 All village members can view and request to join'}
          {privacy === 'private' && '🔒 Invite-only — only leaders can add members'}
          {privacy === 'secret' && '👁️ Hidden from non-members'}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => toggleActive.mutate()} disabled={toggleActive.isPending}>
          {team.is_active
            ? <><ToggleRight size={12} className="mr-1 text-emerald-600" /> Deactivate</>
            : <><ToggleLeft size={12} className="mr-1 text-muted-foreground" /> Activate</>}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowTransfer(v => !v)}>
          <ArrowRightLeft size={12} className="mr-1" /> Transfer ownership
        </Button>
      </div>
      {showTransfer && (
        <div className="flex gap-2">
          <Select value={transferTo} onValueChange={setTransferTo}>
            <SelectTrigger className="h-7 text-xs flex-1"><SelectValue placeholder="Select new owner…" /></SelectTrigger>
            <SelectContent>{members.map((m: any) => <SelectItem key={m.user_id} value={m.user_id}>{m.profiles?.full_name}</SelectItem>)}</SelectContent>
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

type PanelType = 'members' | 'tasks' | 'media' | 'announcements' | 'polls' | 'chat' | 'activity' | 'requests' | 'admin';

const TeamCard: React.FC<{ team: any; isAdmin: boolean; isSuperAdmin: boolean; currentUserId: string; onDelete: () => void; onPin: () => void }> = ({
  team, isAdmin, isSuperAdmin, currentUserId, onDelete, onPin,
}) => {
  const [activePanel, setActivePanel] = useState<PanelType | null>(null);
  const gradient = CATEGORY_GRADIENT[team.category] ?? 'from-gray-500/20 to-slate-500/20';

  // Quick self-join request for public teams
  const queryClient = useQueryClient();
  const { data: myRequest } = useQuery({
    queryKey: ['my-join-request', team.id, currentUserId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_join_requests')
        .select('id, status')
        .eq('team_id', team.id)
        .eq('user_id', currentUserId)
        .maybeSingle();
      return data;
    },
    enabled: team.privacy === 'public' && !!currentUserId,
  });

  const { data: isMember } = useQuery({
    queryKey: ['is-member', team.id, currentUserId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_members')
        .select('id')
        .eq('team_id', team.id)
        .eq('user_id', currentUserId)
        .maybeSingle();
      return !!data;
    },
    enabled: !!currentUserId,
  });

  const { data: pendingRequests = [] } = useQuery({
    queryKey: ['team-join-requests', team.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_join_requests')
        .select('id')
        .eq('team_id', team.id)
        .eq('status', 'pending');
      return data ?? [];
    },
    enabled: isAdmin,
  });

  const requestJoin = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).from('team_join_requests').insert({
        team_id: team.id, user_id: currentUserId,
      });
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['my-join-request', team.id, currentUserId] }); toast.success('Join request sent!'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const privCfg = PRIVACY_CONFIG[(team.privacy ?? 'public') as keyof typeof PRIVACY_CONFIG];
  const healthColor = (() => {
    // Will be computed from tasks in production; placeholder here
    return 'text-emerald-600';
  })();

  const togglePanel = (panel: PanelType) => setActivePanel(curr => curr === panel ? null : panel);

  const panelBtn = (panel: PanelType, icon: React.ReactNode, label: string, badge?: number, danger = false) => {
    const active = activePanel === panel;
    return (
      <button
        type="button"
        onClick={() => togglePanel(panel)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all relative',
          active
            ? danger ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-primary bg-primary text-primary-foreground'
            : danger ? 'border-destructive/25 text-destructive hover:bg-destructive/10' : 'border-border bg-background text-foreground hover:bg-muted'
        )}
      >
        {icon}{label}
        {badge != null && badge > 0 && (
          <span className={cn('absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] flex items-center justify-center font-bold',
            active ? 'bg-white text-primary' : 'bg-primary text-primary-foreground'
          )}>{badge > 9 ? '9+' : badge}</span>
        )}
        {active ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
      </button>
    );
  };

  return (
    <div className={cn('rounded-2xl border border-border bg-card shadow-sm overflow-hidden transition-all', !team.is_active && 'opacity-60')}>
      {/* Gradient header */}
      <div className={cn('h-2 w-full bg-gradient-to-r', gradient)} />

      <div className="p-5">
        {/* Team header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center text-2xl bg-gradient-to-br', gradient, 'border border-border')}>
              {CATEGORY_EMOJI[team.category] ?? '👥'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-bold text-foreground text-base">{team.name}</h4>
                {team.is_pinned && <Pin size={12} className="text-primary" />}
                {!team.is_active && <Badge variant="secondary" className="text-[9px] h-4">Inactive</Badge>}
              </div>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full border border-border">
                  {team.category}
                </span>
                {privCfg && (
                  <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex items-center gap-0.5', privCfg.color)}>
                    {privCfg.icon} {privCfg.label}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {team.privacy === 'public' && !isMember && !isAdmin && (
              myRequest ? (
                <span className="text-[10px] text-muted-foreground border border-border rounded-full px-2 py-0.5">
                  {myRequest.status === 'pending' ? 'Requested' : myRequest.status}
                </span>
              ) : (
                <button
                  onClick={() => requestJoin.mutate()}
                  disabled={requestJoin.isPending}
                  className="text-[10px] font-semibold bg-primary text-primary-foreground rounded-full px-3 py-1 hover:bg-primary/90 transition-colors"
                >
                  <UserPlus size={10} className="inline mr-0.5" /> Join
                </button>
              )
            )}
            {isSuperAdmin && (
              <button onClick={onPin} className="p-1.5 text-muted-foreground hover:text-primary transition-colors rounded-lg hover:bg-muted" title={team.is_pinned ? 'Unpin' : 'Pin'}>
                {team.is_pinned ? <PinOff size={14} /> : <Pin size={14} />}
              </button>
            )}
            {isAdmin && (
              <button onClick={onDelete} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors rounded-lg hover:bg-muted">
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        {team.description && (
          <p className="text-sm text-muted-foreground mt-2.5 leading-relaxed">{team.description}</p>
        )}

        {/* Action buttons */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
          {panelBtn('members', <Users size={12} />, 'Members')}
          {panelBtn('tasks', <ListTodo size={12} />, 'Tasks')}
          {panelBtn('media', <ImageIcon size={12} />, 'Media')}
          {panelBtn('announcements', <Megaphone size={12} />, 'Posts')}
          {panelBtn('polls', <BarChart2 size={12} />, 'Polls')}
          {panelBtn('chat', <MessageCircle size={12} />, 'Chat')}
          {panelBtn('activity', <Activity size={12} />, 'Activity')}
          {isAdmin && pendingRequests.length > 0 && panelBtn('requests', <UserCheck size={12} />, 'Requests', pendingRequests.length)}
          {isSuperAdmin && panelBtn('admin', <Shield size={12} />, 'Admin', undefined, true)}
        </div>

        {/* Panel content */}
        {activePanel && (
          <div className="mt-4 rounded-xl border border-border bg-muted/20 p-4 animate-fade-in-up">
            {activePanel === 'members' && <TeamMembersPanel team={team} isAdmin={isAdmin} />}
            {activePanel === 'tasks' && <TeamTasksPanel team={team} isAdmin={isAdmin} />}
            {activePanel === 'media' && <TeamMediaPanel team={team} isAdmin={isAdmin} />}
            {activePanel === 'announcements' && <TeamAnnouncementsPanel team={team} isAdmin={isAdmin} />}
            {activePanel === 'polls' && <TeamPollsPanel team={team} isAdmin={isAdmin} />}
            {activePanel === 'chat' && <TeamChatPanel team={{ id: team.id, name: team.name }} isAdmin={isAdmin} />}
            {activePanel === 'activity' && <TeamActivityLog teamId={team.id} />}
            {activePanel === 'requests' && <JoinRequestsPanel team={team} />}
            {activePanel === 'admin' && <SuperAdminPanel team={team} />}
          </div>
        )}
      </div>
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
  const [newTeamPrivacy, setNewTeamPrivacy] = useState<'public' | 'private' | 'secret'>('public');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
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
        privacy: newTeamPrivacy,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setShowForm(false); setName(''); setDescription(''); setCategory('General'); setNewTeamPrivacy('public');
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
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['teams'] }); toast.success('Team deleted'); },
  });

  const togglePin = useMutation({
    mutationFn: async ({ id, pinned, teamName }: { id: string; pinned: boolean; teamName: string }) => {
      const { error } = await (supabase as any).from('teams').update({ is_pinned: !pinned }).eq('id', id);
      if (error) throw error;
      await logActivity(id, user!.id, pinned ? 'team_unpinned' : 'team_pinned', teamName);
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['teams'] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const activeTeams = teams.filter((t: any) => t.is_active);
  const inactiveTeams = teams.filter((t: any) => !t.is_active);
  const usedCategories = Array.from(new Set(teams.map((t: any) => t.category as string))) as string[];

  const filteredTeams = teams.filter((team: any) => {
    const haystack = `${team.name} ${team.description ?? ''} ${team.category}`.toLowerCase();
    const matchesSearch = !deferredSearch.trim() || haystack.includes(deferredSearch.trim().toLowerCase());
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' && team.is_active) || (statusFilter === 'inactive' && !team.is_active);
    const matchesCategory = categoryFilter === 'all' || team.category === categoryFilter;
    // Hide secret teams from non-admins
    if (team.privacy === 'secret' && !isAdmin) return false;
    return matchesSearch && matchesStatus && matchesCategory;
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-gradient-to-br from-primary/20 to-primary/5 rounded-2xl flex items-center justify-center border border-primary/20">
            <Users size={22} className="text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Teams <span className="text-muted-foreground font-normal text-base">/ బృందాలు</span></h1>
            <p className="text-xs text-muted-foreground">
              {activeTeams.length} active{inactiveTeams.length > 0 ? `, ${inactiveTeams.length} inactive` : ''} · {teams.length} total
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => queryClient.invalidateQueries({ queryKey: ['teams'] })} className="p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors">
            <RefreshCw size={14} />
          </button>
          {isAdmin && (
            <Button size="sm" className="btn-primary-gradient" onClick={() => setShowForm(!showForm)}>
              {showForm ? <X size={14} className="mr-1" /> : <Plus size={14} className="mr-1" />}
              {showForm ? 'Cancel' : 'New team'}
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <Input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search teams…"
          className="h-9 flex-1 min-w-40"
        />
        <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
          <SelectTrigger className="h-9 w-32 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All teams</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
        {usedCategories.length > 1 && (
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-9 w-36 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {usedCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground flex items-center">
          Showing <span className="font-semibold text-foreground mx-1">{filteredTeams.length}</span> of {teams.length}
        </div>
      </div>

      {/* Create form */}
      {showForm && isAdmin && (
        <div className="rounded-2xl border border-border bg-card shadow-sm p-5 animate-fade-in-up">
          <h3 className="font-bold text-foreground mb-4 flex items-center gap-2"><Plus size={16} className="text-primary" /> Create new team</h3>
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
            <div>
              <Label className="text-sm mb-2 block">Privacy</Label>
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(PRIVACY_CONFIG).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setNewTeamPrivacy(key as any)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-xs font-semibold transition-all flex flex-col items-center gap-1',
                      newTeamPrivacy === key ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted text-foreground'
                    )}
                  >
                    {cfg.icon}{cfg.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground mt-1.5">
                {newTeamPrivacy === 'public' && '🌍 Visible to all village members'}
                {newTeamPrivacy === 'private' && '🔒 Invite-only'}
                {newTeamPrivacy === 'secret' && '👁️ Hidden from non-members'}
              </p>
            </div>
            <Button className="btn-primary-gradient w-full" onClick={() => createTeam.mutate()} disabled={createTeam.isPending}>
              {createTeam.isPending && <Loader2 size={14} className="mr-2 animate-spin" />} Create team
            </Button>
          </div>
        </div>
      )}

      {/* Teams list */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : teams.length === 0 ? (
        <div className="text-center py-20">
          <div className="text-6xl mb-4">👥</div>
          <p className="font-semibold text-foreground text-lg">No teams yet</p>
          <p className="text-sm text-muted-foreground mt-1">Create the first village team!</p>
        </div>
      ) : filteredTeams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-12 text-center">
          <p className="font-semibold text-foreground">No teams match this filter</p>
          <p className="mt-1 text-sm text-muted-foreground">Try another search or category.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTeams.map((team: any) => (
            <TeamCard
              key={team.id}
              team={team}
              isAdmin={isAdmin}
              isSuperAdmin={isSuperAdmin}
              currentUserId={user?.id ?? ''}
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
