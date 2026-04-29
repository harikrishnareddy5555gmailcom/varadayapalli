import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Clock, Eye, EyeOff, ImagePlus, Loader2, Pause, Play, Plus, RotateCcw, Send, Smile, Trash2, Users, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { supabase } from '@/services/supabaseService';
import { uploadFile } from '@/services/storageService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { broadcastVillageNotification, buildNotificationPath } from '@/lib/notifications';
import {
  clearVillageStatusFeatureRequest,
  disableVillageStatusFeature,
  enableVillageStatusFeature,
  hasVillageStatusFeature,
  isVillageStatusSchemaMissing,
  requestVillageStatusFeature,
  subscribeVillageStatusFeatureAvailable,
  subscribeVillageStatusFeatureUnavailable,
} from '@/lib/villageStatusFeature';

type StatusMediaType = 'image' | 'video' | null;

interface StatusProfile {
  full_name: string | null;
  avatar_url: string | null;
}

interface StatusView {
  user_id: string;
  viewed_at: string;
  profiles?: StatusProfile | null;
}

interface StatusReaction {
  user_id: string;
  reaction: string;
  profiles?: StatusProfile | null;
}

interface VillageUser {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
}

interface VillageStatus {
  id: string;
  village_id: string;
  author_id: string;
  content: string | null;
  media_url: string | null;
  media_type: StatusMediaType;
  background: string;
  author_is_secret: boolean;
  expires_at: string;
  is_hidden: boolean;
  created_at: string;
  profiles?: StatusProfile | null;
}

const STATUS_BACKGROUNDS = ['#128c7e', '#075e54', '#25d366', '#7c3aed', '#db2777', '#ea580c', '#0f172a'];
const STATUS_REACTIONS = ['❤️', '👍', '🙏', '👏', '🔥'];
const STATUS_EMOJIS = [':)', '<3', '🙏', '👏', '🔥', '🌾', '🎉', '✅'];
const DEFAULT_DURATION_HOURS = 24;
const STATUS_AUTO_CLOSE_MS = 15000;

function statusAuthorName(status: VillageStatus, currentUserId?: string | null) {
  if (status.author_is_secret) return 'Village Admin';
  if (status.author_id === currentUserId) return 'You';
  return status.profiles?.full_name ?? 'Village Admin';
}

function statusPreview(status: Pick<VillageStatus, 'content' | 'media_type'>) {
  if (status.content?.trim()) return status.content.trim();
  if (status.media_type === 'video') return 'Video status';
  if (status.media_type === 'image') return 'Photo status';
  return 'Status update';
}

function isVideoFile(file: File) {
  return file.type.startsWith('video/');
}

export default function VillageStatusBar() {
  const { user, profile, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const viewerVideoRef = useRef<HTMLVideoElement>(null);
  const [featureAvailable, setFeatureAvailable] = useState(() => hasVillageStatusFeature());
  const [viewerStatus, setViewerStatus] = useState<VillageStatus | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [content, setContent] = useState('');
  const [durationHours, setDurationHours] = useState(DEFAULT_DURATION_HOURS);
  const [background, setBackground] = useState(STATUS_BACKGROUNDS[0]);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [excludedUserIds, setExcludedUserIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [viewerProgress, setViewerProgress] = useState(0);
  const [viewerPaused, setViewerPaused] = useState(false);
  const [imageZoom, setImageZoom] = useState(1);

  const canPostStatus = role === 'admin' || role === 'super_admin';
  const isProtectedAdmin = role === 'admin' && Boolean((profile as any)?.role_change_locked);
  const canSeeInsights = !!viewerStatus && (viewerStatus.author_id === user?.id || role === 'super_admin');
  const closeViewer = () => setViewerStatus(null);

  useOverlayBackNavigation(!!viewerStatus, closeViewer, 'village-status-viewer');

  useEffect(() => {
    const offUnavailable = subscribeVillageStatusFeatureUnavailable(() => setFeatureAvailable(false));
    const offAvailable = subscribeVillageStatusFeatureAvailable(() => setFeatureAvailable(true));
    return () => {
      offUnavailable();
      offAvailable();
    };
  }, []);

  const { data: statuses = [], isLoading } = useQuery<VillageStatus[]>({
    queryKey: ['village-statuses', currentVillage?.id],
    enabled: featureAvailable && !!currentVillage?.id && !!user,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('village_statuses')
        .select(`
          id, village_id, author_id, content, media_url, media_type, background, author_is_secret, expires_at, is_hidden, created_at,
          profiles:profiles!village_statuses_author_id_fkey(full_name, avatar_url)
        `)
        .eq('village_id', currentVillage!.id)
        .order('created_at', { ascending: false });
      if (error) {
        if (isVillageStatusSchemaMissing(error)) {
          disableVillageStatusFeature();
          return [];
        }
        throw error;
      }
      return (data ?? []) as VillageStatus[];
    },
  });

  const { data: viewedStatusIds = [] } = useQuery<string[]>({
    queryKey: ['village-statuses-viewed', currentVillage?.id, user?.id],
    enabled: featureAvailable && !!currentVillage?.id && !!user?.id,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('village_status_views')
        .select('status_id')
        .eq('user_id', user!.id);
      if (error) {
        if (isVillageStatusSchemaMissing(error)) {
          disableVillageStatusFeature();
          return [];
        }
        throw error;
      }
      return (data ?? []).map((row: { status_id: string }) => row.status_id);
    },
  });

  const { data: villageUsers = [] } = useQuery<VillageUser[]>({
    queryKey: ['village-status-audience', currentVillage?.id],
    enabled: canPostStatus && composerOpen && !!currentVillage?.id && !!user?.id,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('profiles')
        .select('user_id, full_name, avatar_url')
        .eq('village_id', currentVillage!.id)
        .eq('status', 'active')
        .neq('user_id', user!.id)
        .order('full_name');
      if (error) throw error;
      return (data ?? []) as VillageUser[];
    },
  });

  const { data: viewerInsights } = useQuery<{ views: StatusView[]; reactions: StatusReaction[] }>({
    queryKey: ['village-status-insights', viewerStatus?.id],
    enabled: !!viewerStatus?.id && canSeeInsights,
    retry: false,
    queryFn: async () => {
      const [viewsRes, reactionsRes] = await Promise.all([
        (supabase as any)
          .from('village_status_views')
          .select('user_id, viewed_at, profiles:profiles!village_status_views_user_id_fkey(full_name, avatar_url)')
          .eq('status_id', viewerStatus!.id)
          .order('viewed_at', { ascending: false }),
        (supabase as any)
          .from('village_status_reactions')
          .select('user_id, reaction, profiles:profiles!village_status_reactions_user_id_fkey(full_name, avatar_url)')
          .eq('status_id', viewerStatus!.id),
      ]);
      if (viewsRes.error) {
        if (isVillageStatusSchemaMissing(viewsRes.error)) {
          disableVillageStatusFeature();
          return { views: [], reactions: [] };
        }
        throw viewsRes.error;
      }
      if (reactionsRes.error) {
        if (isVillageStatusSchemaMissing(reactionsRes.error)) {
          disableVillageStatusFeature();
          return { views: [], reactions: [] };
        }
        throw reactionsRes.error;
      }
      return {
        views: (viewsRes.data ?? []) as StatusView[],
        reactions: (reactionsRes.data ?? []) as StatusReaction[],
      };
    },
  });

  const visibleStatuses = useMemo(
    () => statuses.filter((status) => !status.is_hidden && new Date(status.expires_at).getTime() > Date.now()),
    [statuses],
  );

  const viewedStatusIdSet = useMemo(() => new Set(viewedStatusIds), [viewedStatusIds]);

  const filteredVillageUsers = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    if (!query) return villageUsers;
    return villageUsers.filter((member) => (member.full_name ?? '').toLowerCase().includes(query));
  }, [memberSearch, villageUsers]);

  const canDeleteStatus = (status: VillageStatus) =>
    status.author_id === user?.id || role === 'super_admin' || isProtectedAdmin;

  const resetComposer = () => {
    setContent('');
    setDurationHours(DEFAULT_DURATION_HOURS);
    setBackground(STATUS_BACKGROUNDS[0]);
    setMediaFile(null);
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaPreview(null);
    setUploadProgress(0);
    setExcludedUserIds([]);
    setMemberSearch('');
  };

  const createStatus = useMutation({
    mutationFn: async () => {
      if (!currentVillage?.id || !user?.id) throw new Error('Missing village or user');
      if (!content.trim() && !mediaFile) throw new Error('Add text, photo, or video');

      let mediaUrl: string | null = null;
      let mediaType: StatusMediaType = null;

      if (mediaFile) {
        mediaType = isVideoFile(mediaFile) ? 'video' : 'image';
        mediaUrl = await uploadFile(mediaFile, (progress) => setUploadProgress(progress));
      }

      const expiresAt = new Date(Date.now() + Math.max(1, durationHours) * 60 * 60 * 1000).toISOString();
      const { data, error } = await (supabase as any)
        .from('village_statuses')
        .insert({
          village_id: currentVillage.id,
          author_id: user.id,
          content: content.trim() || null,
          media_url: mediaUrl,
          media_type: mediaType,
          background,
          author_is_secret: role === 'super_admin',
          expires_at: expiresAt,
        })
        .select('id')
        .single();
      if (error) throw error;

      if (excludedUserIds.length > 0) {
        const hiddenRows = excludedUserIds.map((hiddenUserId) => ({
          status_id: data.id,
          user_id: hiddenUserId,
        }));
        const { error: hiddenError } = await (supabase as any)
          .from('village_status_hidden_users')
          .insert(hiddenRows);
        if (hiddenError) throw hiddenError;
      }

      await broadcastVillageNotification({
        villageId: currentVillage.id,
        title: 'New village status',
        message: statusPreview({ content: content.trim() || null, media_type: mediaType }),
        type: 'general',
        actionUrl: buildNotificationPath('/feed', 'status', data.id),
        referenceId: data.id,
        excludeUserId: user.id,
      });

      return data.id as string;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
      queryClient.invalidateQueries({ queryKey: ['village-statuses-viewed', currentVillage?.id, user?.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      resetComposer();
      setComposerOpen(false);
      toast.success('Status shared');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const markViewed = useMutation({
    mutationFn: async (statusId: string) => {
      if (!user?.id) return;
      if (viewedStatusIdSet.has(statusId)) return;
      const { error } = await (supabase as any)
        .from('village_status_views')
        .upsert({ status_id: statusId, user_id: user.id, viewed_at: new Date().toISOString() }, { onConflict: 'status_id,user_id' });
      if (error) {
        if (isVillageStatusSchemaMissing(error)) {
          disableVillageStatusFeature();
          return;
        }
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['village-statuses-viewed', currentVillage?.id, user?.id] });
      queryClient.invalidateQueries({ queryKey: ['village-status-insights', viewerStatus?.id] });
    },
  });

  const reactStatus = useMutation({
    mutationFn: async ({ statusId, reaction }: { statusId: string; reaction: string }) => {
      if (!user?.id) throw new Error('Not signed in');
      const { error } = await (supabase as any)
        .from('village_status_reactions')
        .upsert({ status_id: statusId, user_id: user.id, reaction, created_at: new Date().toISOString() }, { onConflict: 'status_id,user_id' });
      if (error) {
        if (isVillageStatusSchemaMissing(error)) {
          disableVillageStatusFeature();
          return;
        }
        throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['village-status-insights', viewerStatus?.id] }),
  });

  const hideStatus = useMutation({
    mutationFn: async (statusId: string) => {
      const { error } = await (supabase as any)
        .from('village_statuses')
        .update({ is_hidden: true, updated_at: new Date().toISOString() })
        .eq('id', statusId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
      setViewerStatus(null);
      toast.success('Status hidden');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteStatus = useMutation({
    mutationFn: async (statusId: string) => {
      const { error } = await (supabase as any).from('village_statuses').delete().eq('id', statusId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
      setViewerStatus(null);
      toast.success('Status deleted');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const openStatus = (status: VillageStatus) => {
    setViewerStatus(status);
    setViewerProgress(0);
    setViewerPaused(false);
    setImageZoom(1);
    markViewed.mutate(status.id);
  };

  useEffect(() => {
    if (!viewerStatus) {
      setViewerProgress(0);
      setViewerPaused(false);
      setImageZoom(1);
      return;
    }

    if (viewerStatus.media_type === 'video') {
      setViewerProgress(0);
      return;
    }

    if (viewerPaused) return;

    const startedAt = Date.now();
    const startProgress = viewerProgress;
    const remainingMs = Math.max(1, STATUS_AUTO_CLOSE_MS * (100 - startProgress) / 100);
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const nextProgress = Math.min(100, startProgress + (elapsed / remainingMs) * (100 - startProgress));
      setViewerProgress(nextProgress);
      if (nextProgress >= 100) {
        window.clearInterval(timer);
        closeViewer();
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [viewerStatus, viewerPaused]);

  const updateVideoProgress = () => {
    const video = viewerVideoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    setViewerProgress(Math.min(100, (video.currentTime / video.duration) * 100));
  };

  const appendStatusEmoji = (emoji: string) => {
    setContent((current) => `${current}${current ? ' ' : ''}${emoji}`);
  };

  useEffect(() => {
    if (!visibleStatuses.length) return;
    const params = new URLSearchParams(window.location.search);
    const statusId = params.get('status');
    if (!statusId) return;
    const found = visibleStatuses.find((status) => status.id === statusId);
    if (found) openStatus(found);
  }, [visibleStatuses.length]);

  if (!featureAvailable) {
    return (
      <section className="border-b border-border bg-card/95 px-3 py-2 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {canPostStatus
              ? 'Status is off until the backend is ready. Load it when you want to try again.'
              : 'Status is currently unavailable.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                requestVillageStatusFeature();
                enableVillageStatusFeature();
                queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
              }}
              className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Load status
            </button>
            <button
              onClick={() => {
                clearVillageStatusFeatureRequest();
                setFeatureAvailable(false);
              }}
              className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground"
            >
              Keep off
            </button>
          </div>
        </div>
      </section>
    );
  }
  if (!currentVillage || !user) return null;

  return (
    <>
      <section className="border-b border-border bg-card/95 px-3 py-2 shadow-sm">
        <div className="flex items-center gap-3 overflow-x-auto">
          {canPostStatus && (
            <button onClick={() => setComposerOpen(true)} className="flex w-16 flex-shrink-0 flex-col items-center gap-1">
              <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
                <Plus size={22} />
              </span>
              <span className="w-full truncate text-center text-[10px] font-medium text-foreground">Add</span>
            </button>
          )}

          {isLoading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 size={14} className="animate-spin" /> Loading status
            </div>
          ) : visibleStatuses.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">No active village status</p>
          ) : (
            visibleStatuses.map((status) => {
              const viewed = viewedStatusIdSet.has(status.id);
              return (
                <button key={status.id} onClick={() => openStatus(status)} className="flex w-16 flex-shrink-0 flex-col items-center gap-1">
                  <span className={`rounded-full p-0.5 ${viewed ? 'bg-muted' : 'bg-gradient-to-br from-emerald-400 to-cyan-500'}`}>
                    <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-card text-white" style={{ background: status.background }}>
                      {status.media_url && status.media_type === 'image' ? (
                        <img src={status.media_url} alt="" className="h-full w-full object-cover" />
                      ) : status.media_url && status.media_type === 'video' ? (
                        <Camera size={20} />
                      ) : (
                        <span className="px-1 text-center text-[10px] font-bold leading-tight">{status.content?.slice(0, 18)}</span>
                      )}
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[10px] font-medium text-foreground">{statusAuthorName(status, user.id)}</span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {composerOpen && (
        <div className="fixed inset-0 z-[220] overflow-y-auto bg-black/70 p-3 backdrop-blur-sm" onClick={() => setComposerOpen(false)}>
          <div
            className="mx-auto my-4 flex max-h-[calc(100dvh-2rem)] max-w-md flex-col rounded-2xl bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 mb-3 flex items-center justify-between rounded-t-2xl bg-card px-4 pt-4">
              <h3 className="text-base font-bold text-foreground">New village status</h3>
              <button onClick={() => setComposerOpen(false)} className="rounded-full p-2 text-muted-foreground hover:bg-muted"><X size={18} /></button>
            </div>

            <div className="space-y-3 overflow-y-auto px-4 pb-4">
              <div className="rounded-2xl p-4 text-white shadow-inner" style={{ background }}>
                {mediaPreview ? (
                  mediaFile && isVideoFile(mediaFile) ? (
                    <video src={mediaPreview} className="max-h-64 w-full rounded-xl object-contain" controls />
                  ) : (
                    <img src={mediaPreview} alt="" className="max-h-64 w-full rounded-xl object-contain" />
                  )
                ) : (
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Type a status..."
                    className="min-h-40 w-full resize-none bg-transparent text-xl font-bold outline-none placeholder:text-white/70"
                  />
                )}
              </div>

              {mediaPreview && (
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Add caption..."
                  className="min-h-20 w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary/50"
                />
              )}

              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-2">
                <Smile size={15} className="text-muted-foreground" />
                {STATUS_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => appendStatusEmoji(emoji)}
                    className="rounded-lg bg-background px-2 py-1 text-sm shadow-sm hover:bg-primary/10"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {STATUS_BACKGROUNDS.map((color) => (
                  <button key={color} onClick={() => setBackground(color)} className="h-7 w-7 rounded-full border-2 border-card ring-1 ring-border" style={{ background: color }} />
                ))}
                <button onClick={() => fileRef.current?.click()} className="ml-auto flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-foreground">
                  <ImagePlus size={14} /> Media
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
                    setMediaFile(file);
                    setMediaPreview(file ? URL.createObjectURL(file) : null);
                    event.currentTarget.value = '';
                  }}
                />
              </div>

              <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                <Clock size={14} />
                Visible for
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-foreground"
                />
                hours
              </label>

              <div className="rounded-2xl border border-border bg-background/80 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Users size={14} />
                  Hide from selected people
                </div>
                <input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members"
                  className="mb-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none"
                />
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {filteredVillageUsers.map((member) => {
                    const checked = excludedUserIds.includes(member.user_id);
                    return (
                      <label key={member.user_id} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-foreground hover:bg-muted">
                        <span className="truncate">{member.full_name ?? 'Village member'}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setExcludedUserIds((prev) =>
                              prev.includes(member.user_id)
                                ? prev.filter((id) => id !== member.user_id)
                                : [...prev, member.user_id],
                            )
                          }
                        />
                      </label>
                    );
                  })}
                  {filteredVillageUsers.length === 0 && (
                    <p className="px-2 py-1 text-xs text-muted-foreground">Everyone in the village can view this status.</p>
                  )}
                </div>
                {excludedUserIds.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">{excludedUserIds.length} member(s) will not see this status.</p>
                )}
              </div>

              {createStatus.isPending && uploadProgress > 0 && (
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                </div>
              )}

              <div className="sticky bottom-0 bg-card pb-1 pt-2">
                <button
                  onClick={() => createStatus.mutate()}
                  disabled={createStatus.isPending || (!content.trim() && !mediaFile)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {createStatus.isPending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {createStatus.isPending ? 'Posting...' : 'Post status'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {viewerStatus && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9998] flex h-[100dvh] flex-col overflow-hidden bg-black text-white" onClick={closeViewer}>
          <div className="mx-auto flex h-full w-full max-w-md flex-col" onClick={(e) => e.stopPropagation()}>
            <div
              className="z-20 flex shrink-0 flex-col gap-2 bg-black/95 px-3 pb-3 pt-3 shadow-lg shadow-black/20 backdrop-blur-sm"
              style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
            >
              <div className="h-1 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-white transition-[width]" style={{ width: `${viewerProgress}%` }} />
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={closeViewer}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
                  title="Close status"
                  aria-label="Close status"
                >
                  <X size={20} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold leading-tight">{statusAuthorName(viewerStatus, user.id)}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-white/65">
                    <Clock size={12} className="shrink-0" />
                    {formatDistanceToNow(new Date(viewerStatus.created_at), { addSuffix: true })}
                  </p>
                </div>
                {viewerStatus.media_type === 'image' && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setViewerPaused((value) => !value)}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
                      title={viewerPaused ? 'Resume status' : 'Pause status'}
                      aria-label={viewerPaused ? 'Resume status' : 'Pause status'}
                    >
                      {viewerPaused ? <Play size={18} /> : <Pause size={18} />}
                    </button>
                    <button
                      onClick={() => setImageZoom((value) => Math.max(1, value - 0.5))}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
                      title="Zoom out"
                      aria-label="Zoom out"
                    >
                      <ZoomOut size={18} />
                    </button>
                    <button
                      onClick={() => setImageZoom((value) => Math.min(4, value + 0.5))}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
                      title="Zoom in"
                      aria-label="Zoom in"
                    >
                      <ZoomIn size={18} />
                    </button>
                    {imageZoom > 1 && (
                      <button
                        onClick={() => setImageZoom(1)}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
                        title="Reset zoom"
                        aria-label="Reset zoom"
                      >
                        <RotateCcw size={18} />
                      </button>
                    )}
                  </div>
                )}
                {viewerStatus.is_hidden && <EyeOff size={17} className="shrink-0 text-amber-300" />}
                {canDeleteStatus(viewerStatus) && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      onClick={() => hideStatus.mutate(viewerStatus.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20"
                      title="Hide status"
                      aria-label="Hide status"
                      disabled={hideStatus.isPending}
                    >
                      <EyeOff size={18} />
                    </button>
                    <button
                      onClick={() => deleteStatus.mutate(viewerStatus.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500 text-white active:bg-red-600 disabled:opacity-60"
                      title="Delete status"
                      aria-label="Delete status"
                      disabled={deleteStatus.isPending}
                    >
                      {deleteStatus.isPending ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-black">
              <div className="flex min-h-[56dvh] items-center justify-center p-4" style={{ background: viewerStatus.background }}>
                {viewerStatus.media_url ? (
                  viewerStatus.media_type === 'video' ? (
                    <video
                      ref={viewerVideoRef}
                      src={viewerStatus.media_url}
                      className="max-h-[72dvh] max-w-full rounded-2xl"
                      controls
                      autoPlay
                      playsInline
                      onTimeUpdate={updateVideoProgress}
                      onLoadedMetadata={updateVideoProgress}
                      onEnded={closeViewer}
                    />
                  ) : (
                    <div className="flex max-h-[72dvh] max-w-full overflow-auto rounded-2xl">
                      <img
                        src={viewerStatus.media_url}
                        alt=""
                        className="max-h-[72dvh] max-w-full object-contain transition-transform"
                        style={{ transform: `scale(${imageZoom})`, transformOrigin: 'center' }}
                      />
                    </div>
                  )
                ) : (
                  <p className="break-words px-2 text-center text-3xl font-extrabold leading-tight">{viewerStatus.content}</p>
                )}
              </div>

              {viewerStatus.content && viewerStatus.media_url && (
                <p className="px-4 py-2 text-center text-sm font-medium">{viewerStatus.content}</p>
              )}

              <div className="space-y-3 bg-black px-4 pb-5 pt-3" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
                <div className="flex flex-wrap justify-center gap-2">
                  {STATUS_REACTIONS.map((reaction) => (
                    <button key={reaction} onClick={() => reactStatus.mutate({ statusId: viewerStatus.id, reaction })} className="rounded-full bg-white/10 px-3 py-2 text-lg">
                      {reaction}
                    </button>
                  ))}
                </div>

                {canSeeInsights && (
                  <div className="rounded-2xl bg-white/10 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs text-white/70">
                      <span className="flex items-center gap-1"><Eye size={13} /> Viewed by {viewerInsights?.views.length ?? 0}</span>
                      <span>{viewerInsights?.reactions.length ?? 0} reactions</span>
                    </div>
                    <div className="max-h-32 space-y-1 overflow-y-auto text-xs">
                      {(viewerInsights?.views ?? []).map((view) => (
                        <div key={view.user_id} className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1">
                          <span>{view.profiles?.full_name ?? 'Village member'}</span>
                          {viewerInsights?.reactions.find((reaction) => reaction.user_id === view.user_id)?.reaction && (
                            <span>{viewerInsights.reactions.find((reaction) => reaction.user_id === view.user_id)?.reaction}</span>
                          )}
                        </div>
                      ))}
                      {(viewerInsights?.views ?? []).length === 0 && <p className="text-white/50">No views yet</p>}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>,
        document.body,
      )}
    </>
  );
}
