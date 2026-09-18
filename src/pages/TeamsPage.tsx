import React, { useDeferredValue, useRef, useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  Users, Plus, X, Loader2, Trash2, UserPlus, CheckCircle2, Clock, Circle,
  ChevronDown, ChevronUp, ListTodo, Crown, Shield, User as UserIcon, AlertCircle,
  Pin, PinOff, MessageCircle, Send, Activity, Download, CheckCheck,
  Image as ImageIcon, Video, Megaphone, BarChart2, Lock, Globe, EyeOff, Upload,
  FileImage, Flame, UserCheck, Filter, SortAsc, RefreshCw, ChevronLeft,
  ChevronRight, ZoomIn, ArrowRight, Settings, Sparkles, LogOut, Check, Edit,
  Share2, Copy, MessageSquare, QrCode, Printer, FileText, Bell, BellOff
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { format, formatDistanceToNow, isPast } from 'date-fns';
import { cn, optimizeCloudinaryUrl } from '@/lib/utils';
import { TeamChatPanel } from '@/components/teams/TeamChatPanel';
import { uploadFile } from '@/services/storageService';
import { RichEmojiText } from '@/lib/commentUtils';
import { compressImage } from '@/lib/imageCompression';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { sendTeamMembersNotification, sendUserNotification } from '@/lib/notifications';
import { PUBLIC_SITE_URL } from '@/lib/shareLinks';

// ── Constants & Configs ───────────────────────────────────────────────────────

const TEAM_CATEGORIES = [
  'Youth Team', 'Village Development', 'Temple Committee',
  'Festival Organizing', 'Water Management', 'Agriculture',
  'Education', 'Health & Sanitation', 'General'
];

const CATEGORY_GRADIENT: Record<string, string> = {
  'Youth Team':         'from-amber-500/20 via-orange-500/10 to-red-500/20 text-orange-600',
  'Village Development':'from-emerald-500/20 via-teal-500/10 to-green-500/20 text-emerald-600',
  'Temple Committee':   'from-amber-500/20 via-yellow-500/10 to-orange-500/20 text-amber-600',
  'Festival Organizing':'from-purple-500/20 via-pink-500/10 to-rose-500/20 text-purple-600',
  'Water Management':   'from-blue-500/20 via-cyan-500/10 to-sky-500/20 text-blue-600',
  'Agriculture':        'from-green-600/20 via-lime-500/10 to-emerald-500/20 text-green-600',
  'Education':          'from-indigo-500/20 via-blue-500/10 to-sky-500/20 text-indigo-600',
  'Health & Sanitation':'from-rose-500/20 via-pink-500/10 to-red-500/20 text-rose-600',
  'General':            'from-slate-500/20 via-gray-500/10 to-zinc-500/20 text-slate-600',
};

const CATEGORY_EMOJI: Record<string, string> = {
  'Youth Team': '🏃', 'Temple Committee': '⛪', 'Festival Organizing': '🎉',
  'Water Management': '💧', 'Agriculture': '🌾', 'Education': '📚',
  'Health & Sanitation': '🏥', 'Village Development': '🏗️', 'General': '👥',
};

const TASK_STATUSES = {
  pending:     { label: 'Pending',     color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700', icon: <Circle size={12} /> },
  in_progress: { label: 'In Progress', color: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30', icon: <Clock size={12} /> },
  completed:   { label: 'Completed',   color: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', icon: <CheckCircle2 size={12} /> },
  blocked:     { label: 'Blocked',     color: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30', icon: <AlertCircle size={12} /> },
};

const PRIORITY_CONFIG = {
  low:    { label: 'Low',    color: 'text-slate-500', dot: 'bg-slate-400' },
  medium: { label: 'Medium', color: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-400' },
  high:   { label: 'High',   color: 'text-red-600 dark:text-red-400', dot: 'bg-red-500' },
};

const PRIVACY_CONFIG = {
  public:  { label: 'Public',  icon: <Globe size={11} />,   color: 'text-emerald-700 bg-emerald-500/15 border-emerald-500/30 dark:text-emerald-300' },
  private: { label: 'Private', icon: <Lock size={11} />,    color: 'text-amber-700 bg-amber-500/15 border-amber-500/30 dark:text-amber-300' },
  secret:  { label: 'Secret',  icon: <EyeOff size={11} />,  color: 'text-red-700 bg-red-500/15 border-red-500/30 dark:text-red-300' },
};

// ── Profile Map Helper Function ──────────────────────────────────────────────

async function fetchProfilesMap(userIds: string[]): Promise<Map<string, any>> {
  const cleanIds = Array.from(new Set(userIds.filter(id => Boolean(id) && id !== 'undefined')));
  if (cleanIds.length === 0) return new Map();

  const { data: profs1 } = await (supabase as any)
    .from('profiles')
    .select('id, user_id, full_name, avatar_url, mobile_number, occupation')
    .in('user_id', cleanIds);

  const { data: profs2 } = await (supabase as any)
    .from('profiles')
    .select('id, user_id, full_name, avatar_url, mobile_number, occupation')
    .in('id', cleanIds);

  const map = new Map<string, any>();
  [...(profs1 ?? []), ...(profs2 ?? [])].forEach((p: any) => {
    if (p.user_id) map.set(p.user_id, p);
    if (p.id) map.set(p.id, p);
  });
  return map;
}

// ── Task Comments Component ───────────────────────────────────────────────────

const TaskComments: React.FC<{ taskId: string }> = ({ taskId }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');

  const { data: comments = [] } = useQuery({
    queryKey: ['task-comments', taskId],
    queryFn: async () => {
      const { data: rawComments } = await (supabase as any)
        .from('team_task_comments')
        .select('*')
        .eq('task_id', taskId)
        .order('created_at', { ascending: true });
      if (!rawComments || rawComments.length === 0) return [];

      const userIds = rawComments.map((c: any) => c.user_id);
      const profMap = await fetchProfilesMap(userIds);

      return rawComments.map((c: any) => ({
        ...c,
        profiles: profMap.get(c.user_id) ?? null,
      }));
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
    <div className="mt-3 pt-2.5 border-t border-border/60 space-y-2">
      {comments.map((c: any) => (
        <div key={c.id} className="flex items-start gap-2 text-xs">
          <Avatar className="w-5 h-5 flex-shrink-0 mt-0.5 border border-border">
            <AvatarImage src={c.profiles?.avatar_url} />
            <AvatarFallback className="text-[9px] bg-primary/10 text-primary font-bold">
              {c.profiles?.full_name?.charAt(0) ?? 'M'}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0 bg-muted/40 p-2 rounded-lg border border-border/40">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground text-[11px]">{c.profiles?.full_name ?? 'Member'}</span>
              <span className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</span>
            </div>
            <p className="text-muted-foreground mt-0.5 leading-snug"><RichEmojiText text={c.content} /></p>
          </div>
          {c.user_id === user?.id && (
            <button onClick={() => deleteComment.mutate(c.id)} className="text-muted-foreground hover:text-destructive flex-shrink-0 mt-1">
              <X size={12} />
            </button>
          )}
        </div>
      ))}
      <div className="flex gap-2 pt-1">
        <Input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && addComment.mutate()}
          placeholder="Add a comment…"
          className="h-7 text-xs flex-1 bg-background"
        />
        <Button
          size="sm"
          className="h-7 px-3 text-xs bg-primary hover:bg-primary/90 text-primary-foreground gap-1"
          onClick={() => addComment.mutate()}
          disabled={!text.trim() || addComment.isPending}
        >
          <Send size={11} />
        </Button>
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
  const [uploadStage, setUploadStage] = useState<'idle' | 'compressing' | 'uploading'>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);

  const { data: mediaItems = [], isLoading } = useQuery({
    queryKey: ['team-media', team.id],
    queryFn: async () => {
      const { data: rawMedia } = await (supabase as any)
        .from('team_media')
        .select('*')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      if (!rawMedia || rawMedia.length === 0) return [];

      const userIds = rawMedia.map((m: any) => m.uploader_id);
      const profMap = await fetchProfilesMap(userIds);

      return rawMedia.map((m: any) => ({
        ...m,
        profiles: profMap.get(m.uploader_id) ?? null,
      }));
    },
  });

  const uploadMedia = async (file: File) => {
    setUploading(true);
    setUploadStage('idle');
    setUploadProgress(0);
    try {
      const isVideo = file.type.startsWith('video/');
      let uploadable: File = file;
      let durationSeconds: number | null = null;

      if (isVideo) {
        setUploadStage('compressing');
        setUploadProgress(1);
        try {
          const { file: compressedVideo, wasCompressed } = await StatusCompressionService.compressVideo(
            file,
            (pct: number) => {
              setUploadProgress(Math.min(45, Math.max(1, Math.round(pct * 0.45))));
            },
            undefined,
            undefined,
            undefined,
            'standard',
            `team_${team.id}_${Date.now()}`
          );
          uploadable = compressedVideo;
          if (wasCompressed) {
            const saved = (((file.size - compressedVideo.size) / file.size) * 100).toFixed(0);
            toast.success(`Video optimized: ${(file.size / (1024 * 1024)).toFixed(1)}MB → ${(compressedVideo.size / (1024 * 1024)).toFixed(1)}MB (${saved}% saved)`);
          }
        } catch (compErr) {
          console.warn('[VME][TEAMS] Video compression fallback to original:', compErr);
          uploadable = file;
        }
      } else if (file.type.startsWith('image/')) {
        setUploadStage('compressing');
        setUploadProgress(25);
        try {
          uploadable = await compressImage(file, 'memory');
        } catch {
          uploadable = file;
        }
      }

      setUploadStage('uploading');
      let publicUrl = await uploadFile(uploadable, (pct: number) => {
        if (isVideo) {
          setUploadProgress(Math.min(99, Math.round(45 + pct * 0.55)));
        } else {
          setUploadProgress(pct);
        }
      });

      if (isVideo && publicUrl && publicUrl.includes('/video/upload/') && !/\.(mp4|webm|mov)(\?|$)/i.test(publicUrl)) {
        const [base, query] = publicUrl.split('?');
        publicUrl = `${base}.mp4${query ? `?${query}` : ''}`;
      }

      const { error: insertErr } = await (supabase as any).from('team_media').insert({
        team_id: team.id,
        uploader_id: user!.id,
        media_url: publicUrl,
        media_type: isVideo ? 'video' : 'image',
        caption: caption.trim() || null,
        file_name: uploadable.name || file.name,
        file_size: uploadable.size,
        duration: durationSeconds,
      });
      if (insertErr) throw insertErr;

      sendTeamMembersNotification({
        teamId: team.id,
        villageId: team.village_id || '',
        title: `📸 ${team.name}: New ${isVideo ? 'Video' : 'Photo'} Added`,
        message: caption.trim() ? caption.trim().substring(0, 100) : `${isVideo ? 'A video' : 'A photo'} was added to ${team.name}.`,
        type: 'general',
        actionUrl: `/teams?team=${team.id}&tab=media`,
        excludeUserId: user!.id,
      }).catch(err => console.warn('Failed to send team media notification:', err));

      setCaption('');
      queryClient.invalidateQueries({ queryKey: ['team-media', team.id] });
      toast.success(`${isVideo ? 'Video' : 'Photo'} uploaded successfully!`);
    } catch (err: any) {
      toast.error('Upload failed: ' + err.message);
    } finally {
      setUploading(false);
      setUploadStage('idle');
      setUploadProgress(0);
    }
  };

  const deleteMedia = useMutation({
    mutationFn: async (item: any) => {
      const { error: dbErr } = await (supabase as any).from('team_media').delete().eq('id', item.id);
      if (dbErr) throw dbErr;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-media', team.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const images = mediaItems.filter((m: any) => m.media_type === 'image');
  const videos = mediaItems.filter((m: any) => m.media_type === 'video');

  return (
    <div className="space-y-4">
      <div className="rounded-xl border-2 border-dashed border-border bg-muted/20 p-4 space-y-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) { uploadMedia(f); e.target.value = ''; } }}
        />
        <div className="flex items-center gap-3 flex-wrap">
          <Button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs gap-2"
          >
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploading ? (
              uploadStage === 'compressing'
                ? `Optimizing ${uploadProgress}%`
                : `Uploading ${uploadProgress}%`
            ) : 'Upload Photo / Video'}
          </Button>
          <span className="text-xs text-muted-foreground">Formats: JPG, PNG, WebP, MP4, WebM</span>
        </div>
        <Input
          value={caption}
          onChange={e => setCaption(e.target.value)}
          placeholder="Add caption or description (optional)…"
          className="h-9 text-xs bg-background"
          maxLength={200}
        />
        {uploading && (
          <div className="w-full space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-primary flex items-center gap-1.5">
                {uploadStage === 'compressing' ? (
                  <span className="text-cyan-600 dark:text-cyan-400">⚡ VME Optimizing media ({uploadProgress}%)</span>
                ) : (
                  <span className="text-orange-500">⬆ Uploading to cloud ({uploadProgress}%)</span>
                )}
              </span>
              <span className="text-[11px] font-bold text-muted-foreground">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  uploadStage === 'compressing' ? 'bg-cyan-500' : 'bg-primary'
                }`}
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : mediaItems.length === 0 ? (
        <div className="text-center py-10 border rounded-xl bg-card">
          <FileImage size={36} className="mx-auto mb-2 text-muted-foreground/40" />
          <p className="font-semibold text-sm text-foreground">No media shared yet</p>
          <p className="text-xs text-muted-foreground mt-0.5">Upload photos or videos to share with your team.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {images.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <ImageIcon size={13} className="text-emerald-500" /> Photos ({images.length})
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {images.map((item: any) => (
                  <div key={item.id} className="group relative aspect-square rounded-xl overflow-hidden bg-slate-900 border border-border shadow-sm">
                    <img
                      src={optimizeCloudinaryUrl(item.media_url)}
                      alt={item.caption ?? ''}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    {(isAdmin || item.uploader_id === user?.id) && (
                      <button
                        onClick={() => deleteMedia.mutate(item)}
                        className="absolute top-1.5 right-1.5 bg-black/70 hover:bg-red-600 rounded-full p-1 text-white transition-colors"
                        title="Delete photo"
                      >
                        <X size={12} />
                      </button>
                    )}
                    {item.caption && (
                      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 text-[11px] text-white font-medium truncate">
                        {item.caption}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {videos.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Video size={13} className="text-blue-500" /> Videos ({videos.length})
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {videos.map((item: any) => (
                  <div key={item.id} className="group rounded-xl overflow-hidden border border-border bg-card shadow-sm">
                    <video
                      src={optimizeCloudinaryUrl(item.media_url)}
                      className="w-full max-h-48 object-contain bg-black"
                      controls
                    />
                    <div className="flex items-center justify-between p-3">
                      <div>
                        {item.caption && <p className="text-xs font-bold text-foreground leading-tight">{item.caption}</p>}
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {item.profiles?.full_name ?? 'Member'} • {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
                        </p>
                      </div>
                      {(isAdmin || item.uploader_id === user?.id) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:bg-destructive/10"
                          onClick={() => deleteMedia.mutate(item)}
                        >
                          <Trash2 size={14} />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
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
      const { data: rawAnn } = await (supabase as any)
        .from('team_announcements')
        .select('*')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      if (!rawAnn || rawAnn.length === 0) return [];

      const userIds = rawAnn.map((a: any) => a.author_id);
      const profMap = await fetchProfilesMap(userIds);

      return rawAnn.map((a: any) => ({
        ...a,
        profiles: profMap.get(a.author_id) ?? null,
      }));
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
      logTeamActivity(team.id, user!.id, 'posted announcement', content.trim().substring(0, 40));
      sendTeamMembersNotification({
        teamId: team.id,
        villageId: team.village_id,
        title: `${isUrgent ? '🚨' : '📢'} ${team.name}: New Announcement`,
        message: content.trim().substring(0, 100),
        type: 'announcement',
        actionUrl: `/teams?team=${team.id}&tab=announcements`,
        excludeUserId: user!.id,
      });
      setContent(''); setIsUrgent(false); setShowForm(false);
      queryClient.invalidateQueries({ queryKey: ['team-announcements', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity-log', team.id] });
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
    <div className="space-y-4">
      {isAdmin && (
        <div>
          <Button
            size="sm"
            variant={showForm ? "outline" : "default"}
            onClick={() => setShowForm((v) => !v)}
            className="text-xs font-semibold gap-1.5"
          >
            {showForm ? <X size={14} /> : <Plus size={14} />}
            {showForm ? 'Cancel' : 'Post Team Announcement'}
          </Button>

          {showForm && (
            <div className="bg-card border border-border rounded-xl p-4 mt-3 space-y-3 shadow-sm">
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write an announcement to your team members…"
                className="text-sm resize-none bg-background"
                rows={3}
                maxLength={2000}
              />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isUrgent}
                    onChange={(e) => setIsUrgent(e.target.checked)}
                    className="rounded border-border"
                  />
                  <Flame size={14} className={isUrgent ? 'text-red-500' : 'text-slate-400'} />
                  <span>Mark as Urgent Announcement</span>
                </label>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold gap-1.5"
                  onClick={() => post.mutate()}
                  disabled={!content.trim() || post.isPending}
                >
                  {post.isPending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                  Publish
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>
      ) : announcements.length === 0 ? (
        <div className="text-center py-10 border rounded-xl bg-card">
          <Megaphone size={36} className="mx-auto mb-2 text-muted-foreground/40" />
          <p className="font-semibold text-sm text-foreground">No team announcements</p>
          <p className="text-xs text-muted-foreground mt-0.5">Team updates and notices will be posted here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a: any) => (
            <div
              key={a.id}
              className={cn(
                'rounded-xl border p-4 text-sm leading-relaxed transition-all shadow-sm',
                a.is_urgent
                  ? 'border-red-500/40 bg-red-500/10 text-slate-900 dark:text-slate-100'
                  : 'border-border bg-card'
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <Avatar className="w-8 h-8 flex-shrink-0 border border-border mt-0.5">
                    <AvatarImage src={a.profiles?.avatar_url} />
                    <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
                      {a.profiles?.full_name?.charAt(0) ?? 'A'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-foreground">{a.profiles?.full_name ?? 'Team Admin'}</span>
                      {a.is_urgent && (
                        <Badge variant="destructive" className="text-[10px] h-4 px-1.5 gap-0.5">
                          <Flame size={10} /> Urgent
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-medium text-foreground mt-1 whitespace-pre-wrap">{a.content}</p>
                    <p className="text-[11px] text-muted-foreground mt-2">
                      {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => del.mutate(a.id)}
                  >
                    <Trash2 size={14} />
                  </Button>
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
      const { data: rawPolls } = await (supabase as any)
        .from('team_polls')
        .select('*, team_poll_votes(user_id, option_id)')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      if (!rawPolls || rawPolls.length === 0) return [];

      const userIds = rawPolls.map((p: any) => p.author_id);
      const profMap = await fetchProfilesMap(userIds);

      return rawPolls.map((p: any) => ({
        ...p,
        profiles: profMap.get(p.author_id) ?? null,
      }));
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
      logTeamActivity(team.id, user!.id, 'created a poll', question.trim());
      sendTeamMembersNotification({
        teamId: team.id,
        villageId: team.village_id,
        title: `📊 ${team.name}: New Poll Created`,
        message: question.trim(),
        type: 'general',
        actionUrl: `/teams?team=${team.id}&tab=polls`,
        excludeUserId: user!.id,
      });
      setShowForm(false); setQuestion(''); setOptions(['', '']); setEndsAt('');
      queryClient.invalidateQueries({ queryKey: ['team-polls', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity-log', team.id] });
      toast.success('Poll created successfully!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const vote = useMutation({
    mutationFn: async ({ pollId, optionId }: { pollId: string; optionId: string }) => {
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
    <div className="space-y-4">
      {isAdmin && (
        <div>
          <Button
            size="sm"
            variant={showForm ? "outline" : "default"}
            onClick={() => setShowForm((v) => !v)}
            className="text-xs font-semibold gap-1.5"
          >
            {showForm ? <X size={14} /> : <Plus size={14} />}
            {showForm ? 'Cancel' : 'Create Team Poll'}
          </Button>

          {showForm && (
            <div className="bg-card border border-border rounded-xl p-4 mt-3 space-y-3 shadow-sm">
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="What is your poll question?"
                className="text-sm bg-background font-medium"
                maxLength={500}
              />
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-muted-foreground">Options</Label>
                {options.map((opt, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={opt}
                      onChange={(e) => { const n = [...options]; n[i] = e.target.value; setOptions(n); }}
                      placeholder={`Option ${i + 1}`}
                      className="text-xs h-8 bg-background"
                    />
                    {options.length > 2 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        onClick={() => setOptions((o) => o.filter((_, j) => j !== i))}
                      >
                        <X size={14} />
                      </Button>
                    )}
                  </div>
                ))}
                {options.length < 5 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={() => setOptions((o) => [...o, ''])}
                  >
                    <Plus size={12} /> Add Choice
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground shrink-0">Poll Expiry (Optional):</Label>
                <Input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="h-8 text-xs bg-background"
                />
              </div>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold w-full mt-2"
                onClick={() => createPoll.mutate()}
                disabled={createPoll.isPending}
              >
                {createPoll.isPending && <Loader2 size={13} className="animate-spin mr-1.5" />} Create Poll
              </Button>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>
      ) : polls.length === 0 ? (
        <div className="text-center py-10 border rounded-xl bg-card">
          <BarChart2 size={36} className="mx-auto mb-2 text-muted-foreground/40" />
          <p className="font-semibold text-sm text-foreground">No active polls</p>
          <p className="text-xs text-muted-foreground mt-0.5">Create a poll to gather input from your team.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {polls.map((poll: any) => {
            const votes = poll.team_poll_votes ?? [];
            const totalVotes = votes.length;
            const myVote = votes.find((v: any) => v.user_id === user?.id)?.option_id ?? null;
            const isClosed = poll.is_closed || (poll.ends_at && isPast(new Date(poll.ends_at)));
            const opts = poll.options as { id: string; text: string }[];

            return (
              <div
                key={poll.id}
                className={cn(
                  'rounded-xl border p-4 space-y-3 bg-card shadow-sm transition-all',
                  isClosed ? 'opacity-70 border-border' : 'border-primary/40'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-sm text-foreground">{poll.question}</h4>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Created by {poll.profiles?.full_name ?? 'Team Leader'} • {totalVotes} vote{totalVotes !== 1 ? 's' : ''}
                      {poll.ends_at && !isClosed && ` • Ends ${formatDistanceToNow(new Date(poll.ends_at), { addSuffix: true })}`}
                      {isClosed && ' • Closed'}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      {!isClosed && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 text-[10px] px-2"
                          onClick={() => closePoll.mutate(poll.id)}
                        >
                          Close
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        onClick={() => deletePoll.mutate(poll.id)}
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {opts.map((opt) => {
                    const cnt = votes.filter((v: any) => v.option_id === opt.id).length;
                    const pct = totalVotes > 0 ? Math.round((cnt / totalVotes) * 100) : 0;
                    const isMyVote = myVote === opt.id;

                    return (
                      <button
                        key={opt.id}
                        onClick={() => !isClosed && vote.mutate({ pollId: poll.id, optionId: opt.id })}
                        disabled={isClosed}
                        className={cn(
                          'w-full text-left rounded-xl border p-3 text-xs font-medium transition-all relative overflow-hidden',
                          isMyVote
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200 font-bold'
                            : 'border-border bg-muted/30 hover:border-primary/50'
                        )}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-emerald-500/20 dark:bg-emerald-500/30 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative flex items-center justify-between z-10">
                          <span className="flex items-center gap-2">
                            {opt.text}
                            {isMyVote && <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />}
                          </span>
                          <span className="font-bold text-slate-600 dark:text-slate-400">
                            {pct}% ({cnt})
                          </span>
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

// ── Invite & Share Member Modal ───────────────────────────────────────────────

const InviteMemberModal: React.FC<{ team: any; isOpen: boolean; onClose: () => void }> = ({ team, isOpen, onClose }) => {
  const inviteUrl = `${PUBLIC_SITE_URL}/teams?invite=${team.id}`;
  const whatsappMsg = `నమస్కారం! మన గ్రామ విలేజ్ కనెక్ట్ హబ్ లోని '${team.name}' బృందంలో చేరడానికి మిమ్మల్ని ఆహ్వానిస్తున్నాము.\n\nచేరడానికి ఇక్కడ క్లిక్ చేయండి:\n${inviteUrl}`;

  const copyLink = () => {
    navigator.clipboard.writeText(inviteUrl);
    toast.success('Sharable Team Link copied to clipboard!');
  };

  const openWhatsApp = () => {
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappMsg)}`;
    window.open(url, '_blank');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 size={18} className="text-emerald-600" />
            ఆహ్వానించు / షేర్ చేయి (Invite to {team.name})
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-xs text-muted-foreground leading-relaxed">
            Share this invitation with your village members to invite them to join <strong className="text-foreground">{team.name}</strong>.
          </p>

          <Button
            onClick={openWhatsApp}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs gap-2 h-10 shadow-sm"
          >
            <MessageSquare size={16} />
            Share via WhatsApp (వాట్సాప్ ద్వారా ఆహ్వానించు)
          </Button>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Team Invitation Link</Label>
            <div className="flex gap-2">
              <Input
                value={inviteUrl}
                readOnly
                className="text-xs bg-muted/40 font-mono"
              />
              <Button variant="outline" size="sm" onClick={copyLink} className="shrink-0 gap-1.5 text-xs">
                <Copy size={13} />
                Copy
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ── Direct Add Member Modal ───────────────────────────────────────────────────

const AddMemberModal: React.FC<{ team: any; isOpen: boolean; onClose: () => void }> = ({ team, isOpen, onClose }) => {
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<'member' | 'co-leader' | 'leader'>('member');
  const [search, setSearch] = useState('');
  const [showFemaleConfirm, setShowFemaleConfirm] = useState(false);

  const { data: villageProfiles = [], isLoading } = useQuery({
    queryKey: ['village-profiles', currentVillage?.id],
    enabled: isOpen && !!currentVillage?.id,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('profiles')
        .select('id, user_id, full_name, avatar_url, mobile_number, occupation, gender')
        .eq('village_id', currentVillage!.id)
        .order('full_name', { ascending: true });
      return data ?? [];
    },
  });

  const { data: existingMembers = [] } = useQuery({
    queryKey: ['team-members', team.id],
    enabled: isOpen,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_members')
        .select('user_id')
        .eq('team_id', team.id);
      const set = new Set<string>();
      (data ?? []).forEach((m: any) => {
        if (m.user_id) set.add(m.user_id);
        if (m.id) set.add(m.id);
      });
      return Array.from(set);
    },
  });

  const { data: superAdminUserIds = [] } = useQuery({
    queryKey: ['super-admin-user-ids'],
    enabled: isOpen,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('user_roles')
        .select('user_id')
        .eq('role', 'super_admin');
      return (data ?? []).map((r: any) => r.user_id).filter(Boolean);
    },
  });

  const availableProfiles = useMemo(() => {
    const superAdminSet = new Set(superAdminUserIds);
    const existingSet = new Set(existingMembers);

    return villageProfiles.filter((p: any) => {
      // 1. Exclude Super Admin stealth accounts
      if (superAdminSet.has(p.id) || superAdminSet.has(p.user_id)) return false;
      // 2. STRICT EXCLUSION: Do NOT show residents who are already team members
      if (existingSet.has(p.id) || existingSet.has(p.user_id)) return false;

      // 3. Realtime Instant Search matching Name, Mobile Number, or Occupation
      if (search.trim()) {
        const query = search.toLowerCase().trim();
        const nameMatch = (p.full_name ?? '').toLowerCase().includes(query);
        const phoneMatch = (p.mobile_number ?? '').includes(query);
        const occMatch = (p.occupation ?? '').toLowerCase().includes(query);
        return nameMatch || phoneMatch || occMatch;
      }
      return true;
    });
  }, [villageProfiles, existingMembers, superAdminUserIds, search]);

  const selectedProfile = useMemo(() => {
    return availableProfiles.find((p: any) => p.user_id === selectedUserId || p.id === selectedUserId);
  }, [availableProfiles, selectedUserId]);

  const isFemale = selectedProfile?.gender === 'Female' || selectedProfile?.gender?.toLowerCase() === 'female';

  const addMember = useMutation({
    mutationFn: async () => {
      if (!selectedUserId) throw new Error('Please select a member');
      const { error } = await (supabase as any).from('team_members').upsert({
        team_id: team.id,
        user_id: selectedUserId,
        role_in_team: selectedRole,
      }, { onConflict: 'team_id,user_id' });
      if (error) throw error;
    },
    onSuccess: () => {
      sendUserNotification({
        userId: selectedUserId,
        villageId: team.village_id,
        title: `🎉 Joined Team: ${team.name}`,
        message: `You have been added to ${team.name} as a ${selectedRole}.`,
        type: 'general',
        actionUrl: `/teams?team=${team.id}`,
        referenceId: team.id,
      });
      sendTeamMembersNotification({
        teamId: team.id,
        villageId: team.village_id || '',
        title: `👥 ${team.name}: New Member Joined`,
        message: `${selectedProfile?.full_name || 'A resident'} has joined ${team.name} as ${selectedRole}.`,
        type: 'general',
        actionUrl: `/teams?team=${team.id}&tab=members`,
        excludeUserId: selectedUserId,
      }).catch(err => console.warn('Failed to notify team of new member:', err));
      setSelectedUserId('');
      setShowFemaleConfirm(false);
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Member added to team successfully!');
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleAddSubmit = () => {
    if (!selectedUserId) {
      toast.error('Please select a resident to add');
      return;
    }
    if (isFemale && !showFemaleConfirm) {
      setShowFemaleConfirm(true);
    } else {
      addMember.mutate();
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus size={18} className="text-emerald-600" />
              Add Member to {team.name}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-semibold">Search Village Resident</Label>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Type name, letter, or mobile number…"
                className="mt-1 text-xs"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Select Resident</Label>
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {availableProfiles.length} resident(s) available
                </span>
              </div>

              {isLoading ? (
                <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-primary" /></div>
              ) : availableProfiles.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center border rounded-lg bg-muted/20 mt-1">
                  {search ? 'No matching residents found.' : 'All village residents are already in this team.'}
                </p>
              ) : (
                <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                  <SelectTrigger className="mt-1 text-xs bg-background">
                    <SelectValue placeholder="Choose resident from list" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {availableProfiles.map((p: any) => (
                      <SelectItem key={p.user_id || p.id} value={p.user_id || p.id}>
                        <div className="flex items-center justify-between w-full gap-2">
                          <span>{p.full_name} {p.mobile_number ? `(${p.mobile_number})` : ''}</span>
                          {(p.gender === 'Female' || p.gender?.toLowerCase() === 'female') && (
                            <span className="text-[10px] text-pink-600 dark:text-pink-400 font-bold">🌸 Female</span>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {selectedProfile && (
              <div className={cn(
                "p-2.5 rounded-xl border text-xs flex items-center justify-between",
                isFemale ? "bg-pink-50/60 dark:bg-pink-950/30 border-pink-200 dark:border-pink-900/50" : "bg-muted/40 border-border"
              )}>
                <div className="flex items-center gap-2">
                  <Avatar className="w-7 h-7">
                    <AvatarImage src={selectedProfile.avatar_url} />
                    <AvatarFallback className="text-[10px] font-bold">
                      {selectedProfile.full_name?.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-bold text-foreground">{selectedProfile.full_name}</p>
                    <p className="text-[10px] text-muted-foreground">{selectedProfile.occupation || 'Village Resident'}</p>
                  </div>
                </div>
                {isFemale && (
                  <Badge variant="outline" className="text-[10px] bg-pink-100 dark:bg-pink-900/50 text-pink-700 dark:text-pink-300 border-pink-300">
                    🌸 Female Safety Notice
                  </Badge>
                )}
              </div>
            )}

            <div>
              <Label className="text-xs font-semibold">Assign Role in Team</Label>
              <Select value={selectedRole} onValueChange={(v: any) => setSelectedRole(v)}>
                <SelectTrigger className="mt-1 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Member (Regular Team Member)</SelectItem>
                  <SelectItem value="co-leader">Co-Leader (Can manage tasks & media)</SelectItem>
                  <SelectItem value="leader">Leader (Full Team Admin Permissions)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              className={cn(
                "font-bold text-xs",
                isFemale ? "bg-pink-600 hover:bg-pink-500 text-white" : "bg-emerald-600 hover:bg-emerald-500 text-white"
              )}
              onClick={handleAddSubmit}
              disabled={addMember.isPending || !selectedUserId}
            >
              {addMember.isPending && <Loader2 size={13} className="animate-spin mr-1.5" />}
              {isFemale ? '🌸 Confirm & Add Lady Resident' : 'Add Member'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Female Resident Safety Confirmation Dialog */}
      {showFemaleConfirm && (
        <Dialog open={showFemaleConfirm} onOpenChange={setShowFemaleConfirm}>
          <DialogContent className="max-w-md border-pink-500/30">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-pink-600 dark:text-pink-400">
                <Shield size={20} />
                🌸 మహిళా సభ్యురాలి గోప్యతా భద్రతా స్పష్టీకరణ (Female Resident Safety Notice)
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3.5 rounded-xl bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-900/50 text-pink-950 dark:text-pink-200 space-y-2">
                <p className="font-bold flex items-center gap-1.5 text-sm">
                  <span>🌸</span> మీరు {selectedProfile?.full_name} గారిని '{team.name}' లోకి చేర్చుతున్నారు.
                </p>
                <p className="text-xs leading-relaxed opacity-95">
                  మహిళల భద్రత మరియు గోప్యతా నియమాల ప్రకారం, బృందంలో చేర్చుకోవడానికి ఆమె అనుమతి తీసుకున్నారని మరియు ఫోన్ నంబర్ భద్రతను గౌరవిస్తారని ఒకసారి ధృవీకరించండి.
                </p>
                <div className="text-[11px] text-pink-800 dark:text-pink-300 bg-pink-100/60 dark:bg-pink-900/40 p-2 rounded-lg border border-pink-300/40">
                  ⚠️ <strong>Notice:</strong> Female resident contact safety rules apply. Please verify you have her permission before proceeding.
                </div>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setShowFemaleConfirm(false)}>
                రద్దు చేయి (Cancel)
              </Button>
              <Button
                size="sm"
                className="bg-pink-600 hover:bg-pink-500 text-white font-bold text-xs gap-1.5"
                onClick={() => addMember.mutate()}
                disabled={addMember.isPending}
              >
                {addMember.isPending && <Loader2 size={13} className="animate-spin" />}
                అవును, జోడించు (Confirm & Add)
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};

// ── Edit Team Details Modal ───────────────────────────────────────────────────

const EditTeamModal: React.FC<{ team: any; isOpen: boolean; onClose: () => void }> = ({ team, isOpen, onClose }) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState(team.name ?? '');
  const [description, setDescription] = useState(team.description ?? '');
  const [category, setCategory] = useState(team.category ?? 'General');
  const [privacy, setPrivacy] = useState(team.privacy ?? 'public');

  useEffect(() => {
    if (team) {
      setName(team.name ?? '');
      setDescription(team.description ?? '');
      setCategory(team.category ?? 'General');
      setPrivacy(team.privacy ?? 'public');
    }
  }, [team]);

  const updateTeam = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Team name required');
      const { error } = await (supabase as any).from('teams').update({
        name: name.trim(),
        description: description.trim() || null,
        category,
        privacy,
      }).eq('id', team.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Team details updated successfully!');
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Edit size={18} className="text-emerald-600" />
            Edit Team Details
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs font-semibold">Team Name *</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 text-sm font-medium"
            />
          </div>

          <div>
            <Label className="text-xs font-semibold">Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="mt-1 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEAM_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {CATEGORY_EMOJI[cat]} {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs font-semibold">Privacy Access</Label>
            <Select value={privacy} onValueChange={(v: any) => setPrivacy(v)}>
              <SelectTrigger className="mt-1 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="public">🌐 Public (Anyone in village can view)</SelectItem>
                <SelectItem value="private">🔒 Private (Requires Leader approval)</SelectItem>
                <SelectItem value="secret">🙈 Secret (Invited members only)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs font-semibold">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 text-xs resize-none"
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
            onClick={() => updateTeam.mutate()}
            disabled={updateTeam.isPending || !name.trim()}
          >
            {updateTeam.isPending && <Loader2 size={13} className="animate-spin mr-1.5" />} Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ── Team Members Panel ────────────────────────────────────────────────────────

const TeamMembersPanel: React.FC<{ team: any; isAdmin: boolean }> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showAddMember, setShowAddMember] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const { data: members = [], isLoading } = useQuery({
    queryKey: ['team-members', team.id],
    queryFn: async () => {
      let rawMembers: any[] = [];
      const { data, error: memErr } = await (supabase as any)
        .from('team_members')
        .select('*')
        .eq('team_id', team.id);

      if (memErr) {
        // Query fallback executed
        const { data: fbData } = await (supabase as any)
          .from('team_members')
          .select('team_id, user_id, role_in_team')
          .eq('team_id', team.id);
        rawMembers = fbData ?? [];
      } else {
        rawMembers = data ?? [];
      }

      if (!rawMembers || rawMembers.length === 0) return [];

      const userIds = rawMembers.map((m: any) => m.user_id).filter(Boolean);
      const profMap = await fetchProfilesMap(userIds);

      return rawMembers.map((m: any) => ({
        ...m,
        profiles: profMap.get(m.user_id) || profMap.get(m.id) || null,
      }));
    },
  });

  const updateRole = useMutation({
    mutationFn: async ({ memberUserId, role }: { memberUserId: string; role: string }) => {
      const { error } = await (supabase as any)
        .from('team_members')
        .update({ role_in_team: role })
        .eq('team_id', team.id)
        .eq('user_id', memberUserId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      toast.success('Member role updated!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeMember = useMutation({
    mutationFn: async (member: any) => {
      const targetId = member.id;
      const targetUserId = member.user_id;

      if (targetId && targetId !== 'undefined') {
        const { error: err1 } = await (supabase as any).from('team_members').delete().eq('id', targetId);
        if (!err1) return;
      }
      if (targetUserId && targetUserId !== 'undefined') {
        const { error: err2 } = await (supabase as any)
          .from('team_members')
          .delete()
          .eq('team_id', team.id)
          .eq('user_id', targetUserId);
        if (!err2) return;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Member removed');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const leaveTeam = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any)
        .from('team_members')
        .delete()
        .eq('team_id', team.id)
        .eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('You left the team');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>;

  const isMyTeamMember = members.some((m: any) => m.user_id === user?.id);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
          Team Members ({members.length})
        </h4>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs font-semibold gap-1"
            onClick={() => setShowInviteModal(true)}
          >
            <Share2 size={13} className="text-emerald-600" />
            Invite
          </Button>

          {isAdmin && (
            <Button
              size="sm"
              className="h-8 text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-500 text-white"
              onClick={() => setShowAddMember(true)}
            >
              <UserPlus size={14} />
              Add Member
            </Button>
          )}

          {isMyTeamMember && !isAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-semibold gap-1 border-red-200 text-red-600 hover:bg-red-50"
              onClick={() => leaveTeam.mutate()}
            >
              <LogOut size={13} />
              Leave Team
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {members.map((m: any, idx: number) => {
          const isLeader = m.role_in_team === 'leader';
          const isCoLeader = m.role_in_team === 'co-leader';
          const isMe = m.user_id === user?.id;
          const key = m.id || `${m.team_id || team.id}-${m.user_id || idx}`;

          return (
            <div
              key={key}
              className="flex items-center justify-between p-3 rounded-xl border border-border bg-card shadow-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar className="w-10 h-10 border border-border flex-shrink-0">
                  <AvatarImage src={m.profiles?.avatar_url} />
                  <AvatarFallback className="bg-primary/10 text-primary font-bold">
                    {m.profiles?.full_name?.charAt(0) ?? 'M'}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="font-bold text-xs text-foreground truncate">{m.profiles?.full_name ?? 'Member'}</p>
                    {isMe && <span className="text-[10px] text-muted-foreground font-normal">(You)</span>}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    {isLeader && (
                      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[9px] h-4 gap-0.5">
                        <Crown size={9} /> Leader
                      </Badge>
                    )}
                    {isCoLeader && (
                      <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30 text-[9px] h-4 gap-0.5">
                        <Shield size={9} /> Co-Leader
                      </Badge>
                    )}
                    {!isLeader && !isCoLeader && (
                      <Badge variant="secondary" className="text-[9px] h-4">
                        Member
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              {isAdmin && !isMe && (
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Select
                    value={m.role_in_team}
                    onValueChange={(r) => updateRole.mutate({ memberUserId: m.user_id, role: r })}
                  >
                    <SelectTrigger className="h-7 text-[10px] w-24 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="leader">Leader</SelectItem>
                      <SelectItem value="co-leader">Co-Leader</SelectItem>
                      <SelectItem value="member">Member</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:bg-destructive/10"
                    onClick={() => removeMember.mutate(m)}
                    title="Remove Member"
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <AddMemberModal
        team={team}
        isOpen={showAddMember}
        onClose={() => setShowAddMember(false)}
      />

      <InviteMemberModal
        team={team}
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
      />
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
  const [statusFilter, setStatusFilter] = useState('all');

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['team-tasks', team.id],
    queryFn: async () => {
      const { data: rawTasks } = await (supabase as any)
        .from('team_tasks')
        .select('*')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false });
      if (!rawTasks || rawTasks.length === 0) return [];

      const userIds = rawTasks.map((t: any) => t.assigned_to).filter(Boolean);
      const profMap = await fetchProfilesMap(userIds);

      return rawTasks.map((t: any) => ({
        ...t,
        profiles: profMap.get(t.assigned_to) ?? null,
      }));
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ['team-members', team.id],
    queryFn: async () => {
      const { data: rawMembers } = await (supabase as any)
        .from('team_members')
        .select('*')
        .eq('team_id', team.id);
      if (!rawMembers || rawMembers.length === 0) return [];

      const userIds = rawMembers.map((m: any) => m.user_id).filter(Boolean);
      const profMap = await fetchProfilesMap(userIds);

      return rawMembers.map((m: any) => ({
        ...m,
        profiles: profMap.get(m.user_id) ?? null,
      }));
    },
  });

  const createTask = useMutation({
    mutationFn: async () => {
      if (!taskTitle.trim()) throw new Error('Task title required');
      const { error } = await (supabase as any).from('team_tasks').insert({
        team_id: team.id,
        created_by: user!.id,
        title: taskTitle.trim(),
        description: taskDesc.trim() || null,
        priority: taskPriority,
        due_date: taskDue || null,
        assigned_to: assignTo || null,
        status: 'pending',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      if (assignTo) {
        sendUserNotification({
          userId: assignTo,
          villageId: team.village_id,
          title: `📋 Task Assigned in ${team.name}`,
          message: `You were assigned: "${taskTitle.trim()}"`,
          type: 'general',
          actionUrl: `/teams?team=${team.id}&tab=tasks`,
          referenceId: team.id,
        });
      } else {
        sendTeamMembersNotification({
          teamId: team.id,
          villageId: team.village_id,
          title: `📋 New Task in ${team.name}`,
          message: taskTitle.trim(),
          type: 'general',
          actionUrl: `/teams?team=${team.id}&tab=tasks`,
          excludeUserId: user!.id,
        });
      }
      logTeamActivity(team.id, user!.id, 'created a task', taskTitle.trim());
      setShowForm(false); setTaskTitle(''); setTaskDesc(''); setTaskDue(''); setAssignTo('');
      queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity-log', team.id] });
      toast.success('Task created successfully!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateStatus = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: string }) => {
      const { error } = await (supabase as any).from('team_tasks').update({ status }).eq('id', taskId);
      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      logTeamActivity(team.id, user!.id, `updated task status to ${variables.status}`);
      queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-activity-log', team.id] });
    },
  });

  const deleteTask = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await (supabase as any).from('team_tasks').delete().eq('id', taskId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-tasks', team.id] }),
  });

  const filteredTasks = useMemo(() => {
    if (statusFilter === 'all') return tasks;
    return tasks.filter((t: any) => t.status === statusFilter);
  }, [tasks, statusFilter]);

  const completedCount = tasks.filter((t: any) => t.status === 'completed').length;
  const progressPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-[200px]">
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs font-semibold mb-1">
              <span>Task Progress</span>
              <span className="text-emerald-600 dark:text-emerald-400">{completedCount} of {tasks.length} Completed ({progressPct}%)</span>
            </div>
            <Progress value={progressPct} className="h-2" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 text-xs w-[130px] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tasks</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="blocked">Blocked</SelectItem>
            </SelectContent>
          </Select>

          {isAdmin && (
            <Button
              size="sm"
              onClick={() => setShowForm((v) => !v)}
              className="h-8 text-xs font-semibold gap-1 bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              {showForm ? <X size={14} /> : <Plus size={14} />}
              {showForm ? 'Cancel' : 'New Task'}
            </Button>
          )}
        </div>
      </div>

      {showForm && (
        <div className="bg-card border border-border rounded-xl p-4 space-y-3 shadow-sm">
          <Input
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="Task Title *"
            className="text-sm font-semibold bg-background"
          />
          <Textarea
            value={taskDesc}
            onChange={(e) => setTaskDesc(e.target.value)}
            placeholder="Task description (optional)…"
            className="text-xs bg-background resize-none"
            rows={2}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <Label className="text-[11px] text-muted-foreground">Priority</Label>
              <Select value={taskPriority} onValueChange={setTaskPriority}>
                <SelectTrigger className="h-8 text-xs bg-background mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low Priority</SelectItem>
                  <SelectItem value="medium">Medium Priority</SelectItem>
                  <SelectItem value="high">High Priority</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Due Date</Label>
              <Input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="h-8 text-xs bg-background mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Assign To</Label>
              <Select value={assignTo} onValueChange={setAssignTo}>
                <SelectTrigger className="h-8 text-xs bg-background mt-1">
                  <SelectValue placeholder="Select Member" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m: any) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.profiles?.full_name ?? 'Member'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            size="sm"
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs mt-2"
            onClick={() => createTask.mutate()}
            disabled={createTask.isPending || !taskTitle.trim()}
          >
            {createTask.isPending && <Loader2 size={13} className="animate-spin mr-1.5" />} Create Task
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>
      ) : filteredTasks.length === 0 ? (
        <div className="text-center py-10 border rounded-xl bg-card">
          <ListTodo size={36} className="mx-auto mb-2 text-muted-foreground/40" />
          <p className="font-semibold text-sm text-foreground">No tasks assigned</p>
          <p className="text-xs text-muted-foreground mt-0.5">Tasks assigned to your team will appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((t: any) => {
            const st = TASK_STATUSES[t.status as keyof typeof TASK_STATUSES] ?? TASK_STATUSES.pending;
            const pr = PRIORITY_CONFIG[t.priority as keyof typeof PRIORITY_CONFIG] ?? PRIORITY_CONFIG.medium;

            return (
              <div
                key={t.id}
                className="p-4 rounded-xl border border-border bg-card shadow-sm space-y-2 transition-all hover:border-primary/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className={cn("font-bold text-sm text-foreground", t.status === 'completed' && "line-through text-muted-foreground")}>
                        {t.title}
                      </h4>
                      <Badge className={cn("text-[10px] h-4 px-1.5 font-semibold border gap-1", st.color)}>
                        {st.icon} {st.label}
                      </Badge>
                      <span className={cn("text-[10px] font-bold flex items-center gap-1", pr.color)}>
                        <span className={cn("w-1.5 h-1.5 rounded-full", pr.dot)} /> {pr.label} Priority
                      </span>
                    </div>
                    {t.description && (
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{t.description}</p>
                    )}
                  </div>

                  {isAdmin && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive flex-shrink-0"
                      onClick={() => deleteTask.mutate(t.id)}
                    >
                      <Trash2 size={13} />
                    </Button>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs text-muted-foreground flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    {t.profiles?.full_name && (
                      <span className="flex items-center gap-1 font-medium text-foreground">
                        <Avatar className="w-4 h-4">
                          <AvatarImage src={t.profiles.avatar_url} />
                          <AvatarFallback className="text-[8px]">{t.profiles.full_name.charAt(0)}</AvatarFallback>
                        </Avatar>
                        {t.profiles.full_name}
                      </span>
                    )}
                    {t.due_date && (
                      <span className="flex items-center gap-1 text-[11px]">
                        <Clock size={11} /> Due {format(new Date(t.due_date), 'dd MMM yyyy')}
                      </span>
                    )}
                  </div>

                  <Select
                    value={t.status}
                    onValueChange={(val) => updateStatus.mutate({ taskId: t.id, status: val })}
                  >
                    <SelectTrigger className="h-6 text-[11px] w-28 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="in_progress">In Progress</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="blocked">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <TaskComments taskId={t.id} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ── Log Activity Helper ───────────────────────────────────────────────────────

async function logTeamActivity(teamId: string, actorId: string, action: string, targetLabel?: string) {
  try {
    await (supabase as any).from('team_activity_log').insert({
      team_id: teamId,
      actor_id: actorId,
      action,
      target_label: targetLabel ?? null,
    });
  } catch (_) {}
}

// ── Team Activity Timeline Log Panel ──────────────────────────────────────────

const TeamActivityPanel: React.FC<{ team: any }> = ({ team }) => {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['team-activity-log', team.id],
    queryFn: async () => {
      const { data: rawLogs } = await (supabase as any)
        .from('team_activity_log')
        .select('*')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!rawLogs || rawLogs.length === 0) return [];

      const userIds = rawLogs.map((l: any) => l.actor_id);
      const profMap = await fetchProfilesMap(userIds);

      return rawLogs.map((l: any) => ({
        ...l,
        profiles: profMap.get(l.actor_id) ?? null,
      }));
    },
  });

  if (isLoading) return <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>;

  if (logs.length === 0) {
    return (
      <div className="text-center py-8 border rounded-xl bg-card">
        <Activity size={32} className="mx-auto mb-2 text-muted-foreground/40" />
        <p className="font-semibold text-sm text-foreground">No recent activity logged</p>
        <p className="text-xs text-muted-foreground mt-0.5">Team updates, task changes, & announcements will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {logs.map((log: any) => (
        <div key={log.id} className="flex items-start gap-3 p-3 rounded-xl border border-border bg-card shadow-sm">
          <Avatar className="w-8 h-8 mt-0.5 border border-border">
            <AvatarImage src={log.profiles?.avatar_url} />
            <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
              {log.profiles?.full_name?.charAt(0) ?? 'A'}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-foreground">
              <span className="font-bold text-primary">{log.profiles?.full_name ?? 'Team Member'}</span> {log.action}{' '}
              {log.target_label && <span className="font-semibold text-foreground">"{log.target_label}"</span>}
            </p>
            <p className="text-[10px] text-muted-foreground mt-1">
              {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
};

// ── Team QR Code Modal ────────────────────────────────────────────────────────

const TeamQRModal: React.FC<{ team: any; isOpen: boolean; onClose: () => void }> = ({ team, isOpen, onClose }) => {
  const qrUrl = `${PUBLIC_SITE_URL}/teams?team=${team.id}`;
  const encodedUrl = encodeURIComponent(qrUrl);
  const qrImgSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodedUrl}&margin=10`;

  const copyLink = () => {
    navigator.clipboard.writeText(qrUrl);
    toast.success('Team link copied to clipboard!');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm text-center">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center justify-center gap-2">
            <QrCode size={18} className="text-emerald-600" /> {team.name} QR Code
          </DialogTitle>
        </DialogHeader>
        <div className="py-3 flex flex-col items-center justify-center space-y-3">
          <div className="p-3 bg-white rounded-2xl border-2 border-primary/20 shadow-md">
            <img src={qrImgSrc} alt="Team QR Code" className="w-48 h-48 rounded-lg" />
          </div>
          <p className="text-xs text-muted-foreground max-w-xs">
            Scan this QR code with any smartphone camera to open and join <strong>{team.name}</strong>.
          </p>
        </div>
        <DialogFooter className="flex-row justify-center gap-2">
          <Button size="sm" variant="outline" className="text-xs font-semibold gap-1.5" onClick={copyLink}>
            <Copy size={13} /> Copy Link
          </Button>
          <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs gap-1.5" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ── Printable Team Report Generator ──────────────────────────────────────────

function exportTeamReport(team: any, villageName?: string) {
  const printWin = window.open('', '_blank');
  if (!printWin) {
    toast.error('Please allow popups to generate the printable team report.');
    return;
  }

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${team.name} - Team Audit & Activity Report</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 30px; color: #1e293b; max-width: 800px; margin: 0 auto; }
        .header { border-bottom: 2px solid #059669; padding-bottom: 15px; margin-bottom: 25px; }
        .title { font-size: 24px; font-weight: 800; color: #065f46; margin: 0; }
        .subtitle { font-size: 13px; color: #64748b; margin-top: 5px; }
        .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 25px; background: #f8fafc; padding: 15px; border-radius: 12px; border: 1px solid #e2e8f0; }
        .meta-item { font-size: 12px; }
        .meta-label { color: #64748b; font-weight: 600; text-transform: uppercase; font-size: 10px; }
        .meta-val { font-weight: 700; color: #0f172a; margin-top: 2px; }
        .section-title { font-size: 16px; font-weight: 700; margin-top: 25px; margin-bottom: 10px; color: #0f172a; border-left: 4px solid #059669; padding-left: 10px; }
        .footer { margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 15px; font-size: 11px; color: #94a3b8; text-align: center; }
        @media print { body { padding: 0; } }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 class="title">👥 ${team.name}</h1>
        <div class="subtitle">Official Team Audit Report • ${villageName ?? 'Village Connect Hub'}</div>
      </div>

      <div class="meta-grid">
        <div class="meta-item"><div class="meta-label">Category</div><div class="meta-val">${team.category}</div></div>
        <div class="meta-item"><div class="meta-label">Privacy Level</div><div class="meta-val">${(team.privacy ?? 'public').toUpperCase()}</div></div>
        <div class="meta-item"><div class="meta-label">Total Members</div><div class="meta-val">${team.team_members?.length ?? 0} Members</div></div>
      </div>

      <div class="section-title">Team Description</div>
      <p style="font-size: 13px; line-height: 1.6; color: #334155;">${team.description || 'No description provided.'}</p>

      <div class="section-title">Report Summary</div>
      <p style="font-size: 12px; color: #475569;">Generated on ${new Date().toLocaleDateString()} for Gram Sabha & Village Committee records.</p>

      <div class="footer">
        Village Connect Hub • Digital Village Management System
      </div>

      <script>window.onload = function() { window.print(); }</script>
    </body>
    </html>
  `;
  printWin.document.write(html);
  printWin.document.close();
}

// ── Join Requests Panel ───────────────────────────────────────────────────────

const JoinRequestsPanel: React.FC<{ team: any }> = ({ team }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ['team-join-requests', team.id],
    queryFn: async () => {
      const { data: rawReqs } = await (supabase as any)
        .from('team_join_requests')
        .select('*')
        .eq('team_id', team.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      if (!rawReqs || rawReqs.length === 0) return [];

      const userIds = rawReqs.map((r: any) => r.user_id);
      const profMap = await fetchProfilesMap(userIds);

      return rawReqs.map((r: any) => ({
        ...r,
        profiles: profMap.get(r.user_id) ?? null,
      }));
    },
  });

  const review = useMutation({
    mutationFn: async ({ id, status, userId }: { id: string; status: 'approved' | 'denied'; userId: string }) => {
      const { error } = await (supabase as any).from('team_join_requests').update({
        status, reviewed_by: user!.id, reviewed_at: new Date().toISOString(),
      }).eq('id', id);
      if (error) throw error;

      if (status === 'approved') {
        await (supabase as any).from('team_members').upsert({
          team_id: team.id, user_id: userId, role_in_team: 'member',
        }, { onConflict: 'team_id,user_id' });
      }
    },
    onSuccess: (_, variables) => {
      sendUserNotification({
        userId: variables.userId,
        villageId: team.village_id,
        title: `👥 Team Request ${variables.status === 'approved' ? 'Approved' : 'Denied'}`,
        message: `Your request to join ${team.name} was ${variables.status}.`,
        type: 'general',
        actionUrl: `/teams?team=${team.id}`,
        referenceId: team.id,
      });
      queryClient.invalidateQueries({ queryKey: ['team-join-requests', team.id] });
      queryClient.invalidateQueries({ queryKey: ['team-members', team.id] });
      toast.success('Join request updated!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-primary" /></div>;

  if (requests.length === 0) {
    return (
      <div className="text-center py-8 border rounded-xl bg-card">
        <UserCheck size={32} className="mx-auto mb-2 text-muted-foreground/40" />
        <p className="font-semibold text-sm text-foreground">No pending join requests</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {requests.map((r: any) => (
        <div key={r.id} className="flex items-center justify-between p-3 rounded-xl border border-border bg-card shadow-sm">
          <div className="flex items-center gap-3">
            <Avatar className="w-9 h-9 border border-border">
              <AvatarImage src={r.profiles?.avatar_url} />
              <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
                {r.profiles?.full_name?.charAt(0) ?? 'U'}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-bold text-xs text-foreground">{r.profiles?.full_name ?? 'User'}</p>
              <p className="text-[10px] text-muted-foreground">Requested {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs border-red-200 text-red-600 hover:bg-red-50"
              onClick={() => review.mutate({ id: r.id, status: 'denied', userId: r.user_id })}
            >
              Deny
            </Button>
            <Button
              size="sm"
              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              onClick={() => review.mutate({ id: r.id, status: 'approved', userId: r.user_id })}
            >
              Approve
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};

// ── Active Team Workspace Dialog / Dedicated Dashboard View ───────────────────

interface TeamWorkspaceModalProps {
  team: any;
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  isMember: boolean;
}

const TeamWorkspaceModal: React.FC<TeamWorkspaceModalProps> = ({
  team,
  isOpen,
  onClose,
  isAdmin,
  isMember,
}) => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(tabFromUrl || 'chat');
  const [showEditModal, setShowEditModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const tabListRef = useRef<HTMLDivElement>(null);
  useOverlayBackNavigation(isOpen, onClose, 'team-workspace');

  const [isNotifMuted, setIsNotifMuted] = useState(() => {
    if (!user || !team?.id) return false;
    return localStorage.getItem(`vc_team_notif_muted_${team.id}_${user.id}`) === 'true';
  });

  useEffect(() => {
    if (!user || !isOpen || !team?.id) return;
    let isMounted = true;
    (async () => {
      try {
        const { data } = await (supabase as any)
          .from('team_members')
          .select('notifications_enabled')
          .eq('team_id', team.id)
          .eq('user_id', user.id)
          .maybeSingle();
        if (!isMounted) return;
        if (data && typeof data.notifications_enabled === 'boolean') {
          const muted = !data.notifications_enabled;
          setIsNotifMuted(muted);
          if (muted) {
            localStorage.setItem(`vc_team_notif_muted_${team.id}_${user.id}`, 'true');
          } else {
            localStorage.removeItem(`vc_team_notif_muted_${team.id}_${user.id}`);
          }
        }
      } catch (_) {}
    })();
    return () => { isMounted = false; };
  }, [user?.id, team?.id, isOpen]);

  const toggleNotifications = async () => {
    if (!user || !team?.id) return;
    const nextMuted = !isNotifMuted;
    setIsNotifMuted(nextMuted);
    if (nextMuted) {
      localStorage.setItem(`vc_team_notif_muted_${team.id}_${user.id}`, 'true');
      toast.info(`🔕 Muted notifications for ${team.name}`);
    } else {
      localStorage.removeItem(`vc_team_notif_muted_${team.id}_${user.id}`);
      toast.success(`🔔 Notifications enabled for ${team.name}`);
    }

    try {
      await (supabase as any)
        .from('team_members')
        .update({ notifications_enabled: !nextMuted })
        .eq('team_id', team.id)
        .eq('user_id', user.id);
    } catch (_) {}
  };

  useEffect(() => {
    if (tabFromUrl && isOpen) {
      setActiveTab(tabFromUrl);
    }
  }, [tabFromUrl, isOpen]);

  if (!isOpen || !team) return null;

  const gradient = CATEGORY_GRADIENT[team.category] ?? CATEGORY_GRADIENT.General;
  const privCfg = PRIVACY_CONFIG[(team.privacy ?? 'public') as keyof typeof PRIVACY_CONFIG];

  const scrollTabs = (direction: 'left' | 'right') => {
    if (tabListRef.current) {
      const scrollAmount = direction === 'left' ? -150 : 150;
      tabListRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl h-[90vh] flex flex-col p-0 gap-0 overflow-hidden bg-background border-border [&>button]:hidden">
        {/* Workspace Banner Header */}
        <div className={cn("p-4 sm:p-5 border-b border-border bg-gradient-to-r flex flex-row items-center justify-between gap-3 select-none", gradient)}>
          <div className="flex items-center gap-3 min-w-0 pr-2">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-2xl bg-white/90 dark:bg-slate-900/90 text-2xl shadow-sm border border-border flex-shrink-0">
              {CATEGORY_EMOJI[team.category] ?? '👥'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-foreground truncate">{team.name}</h2>
                {privCfg && (
                  <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1', privCfg.color)}>
                    {privCfg.icon} {privCfg.label}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-muted-foreground truncate">{team.category} • Created by {team.profiles?.full_name ?? 'Leader'}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-semibold gap-1 bg-white/80 dark:bg-slate-900/80 border-border px-2 sm:px-3 text-foreground"
              onClick={() => setShowQRModal(true)}
              title="Team QR Code"
            >
              <QrCode size={13} className="text-emerald-600" />
              <span className="hidden sm:inline">QR Code</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-semibold gap-1 bg-white/80 dark:bg-slate-900/80 border-border px-2 sm:px-3 text-foreground"
              onClick={() => exportTeamReport(team, (team as any).village_name)}
              title="Printable Audit Summary Report"
            >
              <Printer size={13} className="text-amber-600" />
              <span className="hidden sm:inline">Report</span>
            </Button>

            {isMember && (
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "h-8 text-xs font-semibold gap-1 px-2 sm:px-3 transition-colors",
                  isNotifMuted
                    ? "bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 border-red-200 dark:border-red-900"
                    : "bg-white/80 hover:bg-white dark:bg-slate-900/80 border-border text-foreground"
                )}
                onClick={toggleNotifications}
                title={isNotifMuted ? "Team notifications are muted. Tap to enable." : "Team notifications are active. Tap to mute."}
              >
                {isNotifMuted ? (
                  <>
                    <BellOff size={13} className="text-red-500" />
                    <span className="hidden sm:inline">Muted</span>
                  </>
                ) : (
                  <>
                    <Bell size={13} className="text-emerald-600" />
                    <span className="hidden sm:inline">Alerts On</span>
                  </>
                )}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-semibold gap-1 bg-white/80 dark:bg-slate-900/80 border-border px-2 sm:px-3"
              onClick={() => setShowInviteModal(true)}
            >
              <Share2 size={13} className="text-emerald-600" />
              <span className="hidden sm:inline">Invite</span>
            </Button>

            {isAdmin && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs font-semibold gap-1 bg-white/80 dark:bg-slate-900/80 border-border px-2 sm:px-3"
                onClick={() => setShowEditModal(true)}
              >
                <Edit size={13} />
                <span className="hidden sm:inline">Edit</span>
              </Button>
            )}

            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg bg-white/50 dark:bg-slate-900/50" onClick={onClose}>
              <X size={18} />
            </Button>
          </div>
        </div>

        {/* Tabbed Navigation Bar */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
          <div className="relative px-2 sm:px-4 border-b border-border bg-card flex items-center">
            <button
              onClick={() => scrollTabs('left')}
              className="p-1 text-slate-400 hover:text-foreground transition-colors shrink-0 sm:hidden"
              title="Scroll left"
            >
              <ChevronLeft size={16} />
            </button>

            <div
              ref={tabListRef}
              className="flex-1 overflow-x-auto scroll-smooth no-scrollbar"
            >
              <TabsList className="h-11 bg-transparent gap-1 p-0 flex justify-start flex-nowrap min-w-max">
                <TabsTrigger value="chat" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <MessageCircle size={14} /> Team Chat
                </TabsTrigger>
                <TabsTrigger value="tasks" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <ListTodo size={14} /> Tasks
                </TabsTrigger>
                <TabsTrigger value="announcements" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <Megaphone size={14} /> Posts
                </TabsTrigger>
                <TabsTrigger value="polls" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <BarChart2 size={14} /> Polls
                </TabsTrigger>
                <TabsTrigger value="media" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <ImageIcon size={14} /> Media
                </TabsTrigger>
                <TabsTrigger value="members" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <Users size={14} /> Members
                </TabsTrigger>
                <TabsTrigger value="activity" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                  <Activity size={14} /> Activity Log
                </TabsTrigger>
                {isAdmin && (
                  <TabsTrigger value="requests" className="text-xs font-semibold gap-1.5 px-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
                    <UserCheck size={14} /> Requests
                  </TabsTrigger>
                )}
              </TabsList>
            </div>

            <button
              onClick={() => scrollTabs('right')}
              className="p-1 text-slate-400 hover:text-foreground transition-colors shrink-0 sm:hidden"
              title="Scroll right"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-auto p-4 sm:p-5 bg-background">
            <TabsContent value="chat" className="m-0 h-full">
              <TeamChatPanel team={{ id: team.id, name: team.name }} isAdmin={isAdmin} />
            </TabsContent>

            <TabsContent value="tasks" className="m-0">
              <TeamTasksPanel team={team} isAdmin={isAdmin} />
            </TabsContent>

            <TabsContent value="announcements" className="m-0">
              <TeamAnnouncementsPanel team={team} isAdmin={isAdmin} />
            </TabsContent>

            <TabsContent value="polls" className="m-0">
              <TeamPollsPanel team={team} isAdmin={isAdmin} />
            </TabsContent>

            <TabsContent value="media" className="m-0">
              <TeamMediaPanel team={team} isAdmin={isAdmin} />
            </TabsContent>

            <TabsContent value="members" className="m-0">
              <TeamMembersPanel team={team} isAdmin={isAdmin} />
            </TabsContent>

            <TabsContent value="activity" className="m-0">
              <TeamActivityPanel team={team} />
            </TabsContent>

            {isAdmin && (
              <TabsContent value="requests" className="m-0">
                <JoinRequestsPanel team={team} />
              </TabsContent>
            )}
          </div>
        </Tabs>

        <EditTeamModal
          team={team}
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
        />

        <InviteMemberModal
          team={team}
          isOpen={showInviteModal}
          onClose={() => setShowInviteModal(false)}
        />

        <TeamQRModal
          team={team}
          isOpen={showQRModal}
          onClose={() => setShowQRModal(false)}
        />
      </DialogContent>
    </Dialog>
  );
};

// ── Main Teams Dashboard Page ─────────────────────────────────────────────────

const TeamsPage: React.FC = () => {
  const { user, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();

  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';

  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState<any | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [newTeamPrivacy, setNewTeamPrivacy] = useState<'public' | 'private' | 'secret'>('public');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [tabFilter, setTabFilter] = useState<'all' | 'my' | 'public'>('all');

  // Fetch all village teams
  const { data: teams = [], isLoading } = useQuery({
    queryKey: ['teams', currentVillage?.id],
    enabled: !!currentVillage?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: rawTeams, error } = await (supabase as any)
        .from('teams')
        .select('*')
        .eq('village_id', currentVillage!.id)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (!rawTeams || rawTeams.length === 0) return [];

      const creatorIds = rawTeams.map((t: any) => t.created_by).filter(Boolean);
      const teamIds = rawTeams.map((t: any) => t.id).filter(Boolean);

      const profMap = await fetchProfilesMap(creatorIds);

      const { data: allMembers } = await (supabase as any)
        .from('team_members')
        .select('*')
        .in('team_id', teamIds);

      return rawTeams.map((t: any) => {
        const tMembers = (allMembers ?? []).filter((m: any) => m.team_id === t.id);
        return {
          ...t,
          profiles: profMap.get(t.created_by) ?? null,
          team_members: tMembers,
        };
      });
    },
  });

  // Auto-open workspace when ?team=UUID is in URL (from notification or QR scan)
  useEffect(() => {
    const targetTeamId = searchParams.get('team');
    if (targetTeamId && teams.length > 0) {
      const matched = teams.find((t: any) => t.id === targetTeamId);
      if (matched && (!selectedTeam || selectedTeam.id !== matched.id)) {
        setSelectedTeam(matched);
      }
    }
  }, [teams, searchParams]);

  const handleCloseWorkspace = () => {
    setSelectedTeam(null);
    if (searchParams.get('team')) {
      setSearchParams({}, { replace: true });
    }
  };

  // Fetch my join requests
  const { data: myRequests = [] } = useQuery({
    queryKey: ['my-join-requests', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('team_join_requests')
        .select('*')
        .eq('user_id', user!.id);
      return data ?? [];
    },
  });

  // Create Team Mutation
  const createTeam = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Team name required');
      const { data, error } = await (supabase as any)
        .from('teams')
        .insert({
          village_id: currentVillage!.id,
          name: name.trim(),
          description: description.trim() || null,
          category,
          created_by: user!.id,
          is_active: true,
          is_pinned: false,
          privacy: newTeamPrivacy,
        })
        .select()
        .single();
      if (error) throw error;

      if (data?.id) {
        await (supabase as any).from('team_members').upsert(
          { team_id: data.id, user_id: user!.id, role_in_team: 'leader' },
          { onConflict: 'team_id,user_id' }
        );
      }
    },
    onSuccess: () => {
      setShowCreateModal(false); setName(''); setDescription(''); setCategory('General'); setNewTeamPrivacy('public');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Team created successfully!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Delete Team Mutation
  const deleteTeam = useMutation({
    mutationFn: async (id: string) => {
      const childTables = [
        'team_task_comments',
        'team_tasks',
        'team_announcements',
        'team_media',
        'team_messages',
        'team_poll_votes',
        'team_polls',
        'team_join_requests',
        'team_activity_log',
        'team_members',
      ];
      for (const table of childTables) {
        try {
          await (supabase as any).from(table).delete().eq('team_id', id);
        } catch { /* ignore */ }
      }
      const { error } = await (supabase as any).from('teams').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('Team deleted');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Request Join Team Mutation
  const requestJoin = useMutation({
    mutationFn: async (teamId: string) => {
      const { error } = await (supabase as any).from('team_join_requests').insert({
        team_id: teamId, user_id: user!.id, status: 'pending',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-join-requests', user?.id] });
      toast.success('Join request sent to team leader!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Filtered Teams Computation
  const filteredTeams = useMemo(() => {
    return teams.filter((t: any) => {
      const isMember = t.team_members?.some((m: any) => m.user_id === user?.id);
      if (tabFilter === 'my' && !isMember) return false;
      if (tabFilter === 'public' && t.privacy !== 'public') return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        return t.name.toLowerCase().includes(query) || (t.description ?? '').toLowerCase().includes(query);
      }
      return true;
    });
  }, [teams, tabFilter, categoryFilter, search, user?.id]);

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header Dashboard Area */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-foreground tracking-tight flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/20">
              👥
            </span>
            గ్రామ బృందాలు (Village Teams & Committees)
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Collaborative committees, task tracking, & group discussions • {currentVillage?.name}
          </p>
        </div>

        {isAdmin && (
          <Button
            size="sm"
            onClick={() => setShowCreateModal(true)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs gap-1.5 shadow-sm"
          >
            <Plus size={16} />
            కొత్త బృందం (Create Team)
          </Button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-card p-3 rounded-2xl border border-border shadow-sm">
        <div className="flex items-center gap-1.5 bg-muted/60 p-1 rounded-xl">
          <button
            onClick={() => setTabFilter('all')}
            className={cn("px-3 py-1 rounded-lg text-xs font-semibold transition-all", tabFilter === 'all' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            All Teams ({teams.length})
          </button>
          <button
            onClick={() => setTabFilter('my')}
            className={cn("px-3 py-1 rounded-lg text-xs font-semibold transition-all", tabFilter === 'my' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            My Teams
          </button>
          <button
            onClick={() => setTabFilter('public')}
            className={cn("px-3 py-1 rounded-lg text-xs font-semibold transition-all", tabFilter === 'public' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            Public Teams
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-8 text-xs w-[150px] bg-background">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">అన్ని వర్గాలు (All)</SelectItem>
              {TEAM_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {CATEGORY_EMOJI[cat]} {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search teams…"
            className="h-8 text-xs w-[160px] sm:w-[200px] bg-background"
          />
        </div>
      </div>

      {/* Teams Grid */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={28} className="animate-spin text-primary" /></div>
      ) : filteredTeams.length === 0 ? (
        <div className="text-center py-16 border rounded-2xl bg-card shadow-sm p-6">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Users size={28} />
          </div>
          <h3 className="font-bold text-base text-foreground">No Teams Found</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
            No active teams match your selected filters. Create a team or clear filters to view teams.
          </p>
          {isAdmin && (
            <Button className="mt-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5" onClick={() => setShowCreateModal(true)}>
              <Plus size={15} /> Create First Team
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTeams.map((team: any) => {
            const gradient = CATEGORY_GRADIENT[team.category] ?? CATEGORY_GRADIENT.General;
            const privCfg = PRIVACY_CONFIG[(team.privacy ?? 'public') as keyof typeof PRIVACY_CONFIG];
            const memberCount = team.team_members?.length ?? 0;
            const isMember = team.team_members?.some((m: any) => m.user_id === user?.id);
            const isLeaderOrAdmin = isAdmin || team.created_by === user?.id || team.team_members?.some((m: any) => m.user_id === user?.id && (m.role_in_team === 'leader' || m.role_in_team === 'co-leader'));
            const myReq = myRequests.find((r: any) => r.team_id === team.id);

            return (
              <div
                key={team.id}
                className="group rounded-2xl border border-border bg-card shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className={cn("h-3 w-full bg-gradient-to-r", gradient)} />
                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={cn("w-11 h-11 rounded-xl flex items-center justify-center text-2xl bg-gradient-to-br border border-border flex-shrink-0 shadow-sm", gradient)}>
                          {CATEGORY_EMOJI[team.category] ?? '👥'}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-base text-foreground truncate group-hover:text-primary transition-colors">
                            {team.name}
                          </h3>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className="text-[10px] font-semibold text-muted-foreground bg-muted px-2 py-0.5 rounded-full border">
                              {team.category}
                            </span>
                            {privCfg && (
                              <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full border flex items-center gap-0.5', privCfg.color)}>
                                {privCfg.icon} {privCfg.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isAdmin && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive flex-shrink-0"
                          onClick={(e) => { e.stopPropagation(); deleteTeam.mutate(team.id); }}
                          title="Delete Team"
                        >
                          <Trash2 size={14} />
                        </Button>
                      )}
                    </div>

                    {team.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {team.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-border bg-muted/20 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
                    <Users size={14} className="text-primary" />
                    <span>{memberCount} Members</span>
                  </div>

                  {isMember || isLeaderOrAdmin ? (
                    <Button
                      size="sm"
                      className="h-8 text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-500 text-white"
                      onClick={() => setSelectedTeam(team)}
                    >
                      <span>Open Workspace</span>
                      <ArrowRight size={13} />
                    </Button>
                  ) : myReq ? (
                    <Badge variant="outline" className="text-[10px] font-semibold text-amber-600 bg-amber-50 dark:bg-amber-500/10">
                      Request Pending
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-semibold gap-1 border-primary text-primary hover:bg-primary/10"
                      onClick={() => requestJoin.mutate(team.id)}
                      disabled={requestJoin.isPending}
                    >
                      <UserPlus size={13} />
                      <span>Join Team</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Team Dialog */}
      <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 text-base">
                ➕
              </span>
              కొత్త బృందం సృష్టించు (Create Team)
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-semibold">Team Name *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Varadayapalli Youth Committee"
                className="mt-1 text-sm font-medium"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="mt-1 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEAM_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {CATEGORY_EMOJI[cat]} {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-semibold">Privacy Access</Label>
              <Select value={newTeamPrivacy} onValueChange={(v: any) => setNewTeamPrivacy(v)}>
                <SelectTrigger className="mt-1 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="public">🌐 Public (Anyone in village can view)</SelectItem>
                  <SelectItem value="private">🔒 Private (Requires Leader approval)</SelectItem>
                  <SelectItem value="secret">🙈 Secret (Invited members only)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-semibold">Description (Optional)</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the team's objectives and goals…"
                className="mt-1 text-xs resize-none"
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
              onClick={() => createTeam.mutate()}
              disabled={createTeam.isPending || !name.trim()}
            >
              {createTeam.isPending && <Loader2 size={14} className="animate-spin mr-1.5" />} Create Team
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Active Team Workspace Dashboard Modal */}
      {selectedTeam && (
        <TeamWorkspaceModal
          team={selectedTeam}
          isOpen={!!selectedTeam}
          onClose={handleCloseWorkspace}
          isAdmin={isAdmin || selectedTeam.created_by === user?.id}
          isMember={selectedTeam.team_members?.some((m: any) => m.user_id === user?.id)}
        />
      )}
    </div>
  );
};

export default TeamsPage;
