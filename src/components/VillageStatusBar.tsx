import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Clock, Eye, FileAudio, ImagePlus, Loader2, Plus, Send, SlidersHorizontal, Smile, Trash2, Users, X } from 'lucide-react';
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

type StatusMediaType = 'image' | 'video' | 'audio' | null;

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
  if (status.media_type === 'audio') return 'Audio status';
  if (status.media_type === 'image') return 'Photo status';
  return 'Status update';
}

function isVideoFile(file: File) {
  return file.type.startsWith('video/');
}

function isAudioFile(file: File) {
  return file.type.startsWith('audio/');
}

function getMediaType(file: File): StatusMediaType {
  if (isVideoFile(file)) return 'video';
  if (isAudioFile(file)) return 'audio';
  return 'image';
}

export default function VillageStatusBar() {
  const { user, profile, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const viewerVideoRef = useRef<HTMLVideoElement>(null);
  const imageGestureRef = useRef<{
    lastDistance: number | null;
    lastCenter: { x: number; y: number } | null;
    lastPointer: { x: number; y: number } | null;
  }>({ lastDistance: null, lastCenter: null, lastPointer: null });
  const [featureAvailable, setFeatureAvailable] = useState(() => hasVillageStatusFeature());
  const [viewerStatus, setViewerStatus] = useState<VillageStatus | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [statusSettingsOpen, setStatusSettingsOpen] = useState(false);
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
  const [imagePan, setImagePan] = useState({ x: 0, y: 0 });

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
    enabled: canPostStatus && statusSettingsOpen && !!currentVillage?.id && !!user?.id,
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

  const clearMedia = () => {
    setMediaFile(null);
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaPreview(null);
  };

  const createStatus = useMutation({
    mutationFn: async () => {
      if (!currentVillage?.id || !user?.id) throw new Error('Missing village or user');
      if (!content.trim() && !mediaFile) throw new Error('Add text, photo, or video');

      let mediaUrl: string | null = null;
      let mediaType: StatusMediaType = null;

      if (mediaFile) {
        mediaType = getMediaType(mediaFile);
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
      setStatusSettingsOpen(false);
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

  const deleteStatus = useMutation({
    mutationFn: async (statusId: string) => {
      const { error } = await (supabase as any)
        .from('village_statuses')
        .delete()
        .eq('id', statusId);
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
    setImagePan({ x: 0, y: 0 });
    markViewed.mutate(status.id);
  };

  useEffect(() => {
    if (!viewerStatus) {
      setViewerProgress(0);
      setViewerPaused(false);
      setImageZoom(1);
      setImagePan({ x: 0, y: 0 });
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

  const resetImageZoom = () => {
    setImageZoom(1);
    setImagePan({ x: 0, y: 0 });
    setViewerPaused(false);
    imageGestureRef.current = { lastDistance: null, lastCenter: null, lastPointer: null };
  };

  const adjustImageZoom = (nextZoom: number) => {
    const clamped = Math.min(5, Math.max(1, nextZoom));
    setImageZoom(clamped);
    setViewerPaused(clamped > 1);
    if (clamped === 1) setImagePan({ x: 0, y: 0 });
  };

  const getTouchDistance = (touches: TouchList) => {
    const [first, second] = [touches[0], touches[1]];
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  };

  const getTouchCenter = (touches: TouchList) => ({
    x: (touches[0].clientX + touches[1].clientX) / 2,
    y: (touches[0].clientY + touches[1].clientY) / 2,
  });

  const handleImageTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2) {
      setViewerPaused(true);
      imageGestureRef.current.lastDistance = getTouchDistance(event.touches);
      imageGestureRef.current.lastCenter = getTouchCenter(event.touches);
      imageGestureRef.current.lastPointer = null;
      return;
    }

    if (event.touches.length === 1) {
      setViewerPaused(true);
      imageGestureRef.current.lastPointer = {
        x: event.touches[0].clientX,
        y: event.touches[0].clientY,
      };
    }
  };

  const handleImageTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 2) {
      event.preventDefault();
      const distance = getTouchDistance(event.touches);
      const center = getTouchCenter(event.touches);
      const previousDistance = imageGestureRef.current.lastDistance ?? distance;
      const previousCenter = imageGestureRef.current.lastCenter ?? center;
      const ratio = distance / previousDistance;
      setViewerPaused(true);
      setImageZoom((current) => {
        const clamped = Math.min(5, Math.max(1, current * ratio));
        if (clamped === 1) setImagePan({ x: 0, y: 0 });
        return clamped;
      });
      setImagePan((current) => ({
        x: current.x + center.x - previousCenter.x,
        y: current.y + center.y - previousCenter.y,
      }));
      imageGestureRef.current.lastDistance = distance;
      imageGestureRef.current.lastCenter = center;
      return;
    }

    if (event.touches.length === 1 && imageZoom > 1 && imageGestureRef.current.lastPointer) {
      event.preventDefault();
      const pointer = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      const previous = imageGestureRef.current.lastPointer;
      setImagePan((current) => ({
        x: current.x + pointer.x - previous.x,
        y: current.y + pointer.y - previous.y,
      }));
      imageGestureRef.current.lastPointer = pointer;
    }
  };

  const handleImageTouchEnd = () => {
    imageGestureRef.current = { lastDistance: null, lastCenter: null, lastPointer: null };
    if (imageZoom <= 1) setViewerPaused(false);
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
            <button
              onClick={() => setComposerOpen(true)}
              className="group flex w-16 flex-shrink-0 flex-col items-center gap-1 transition-transform active:scale-95 duration-200"
            >
              <span className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-muted-foreground/30 group-hover:border-emerald-500 group-hover:bg-emerald-50/5 dark:group-hover:bg-emerald-500/5 transition-all duration-300">
                <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Plus size={20} className="transition-transform group-hover:rotate-90 duration-300" />
                  )}
                </span>
                {profile?.avatar_url && (
                  <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-card shadow-sm">
                    <Plus size={12} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="w-full truncate text-center text-[10px] font-semibold text-muted-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                Add Status
              </span>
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
                <button
                  key={status.id}
                  onClick={() => openStatus(status)}
                  className="group flex w-16 flex-shrink-0 flex-col items-center gap-1 transition-transform active:scale-95 duration-200"
                >
                  <span
                    className={`flex h-14 w-14 items-center justify-center rounded-full p-0.5 transition-all duration-300 ${
                      viewed
                        ? 'bg-muted group-hover:bg-muted-foreground/30'
                        : 'bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-500 shadow-sm group-hover:shadow-emerald-500/20'
                    }`}
                  >
                    <span
                      className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-card text-white"
                      style={{ background: status.background }}
                    >
                      {status.media_url && status.media_type === 'image' ? (
                        <img src={status.media_url} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-110 duration-500" />
                      ) : status.media_url && status.media_type === 'video' ? (
                        <Camera size={20} className="transition-transform group-hover:scale-110 duration-300" />
                      ) : status.media_url && status.media_type === 'audio' ? (
                        <FileAudio size={20} className="transition-transform group-hover:scale-110 duration-300" />
                      ) : (
                        <span className="px-1 text-center text-[10px] font-extrabold leading-tight tracking-tight break-words line-clamp-3">
                          {status.content?.slice(0, 18)}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="w-full truncate text-center text-[10px] font-semibold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                    {statusAuthorName(status, user.id)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {composerOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[99999] overflow-y-auto bg-black/70 p-2 backdrop-blur-sm sm:p-3"
          style={{
            paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
            paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
          }}
          onClick={() => {
            resetComposer();
            setComposerOpen(false);
          }}
        >
          <div
            className="relative mx-auto my-1 flex max-h-[calc(100dvh-1rem)] max-w-md flex-col rounded-2xl bg-card shadow-2xl sm:my-4 sm:max-h-[calc(100dvh-2rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => {
                resetComposer();
                setComposerOpen(false);
              }}
              className="absolute right-3 top-3 z-30 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/80 text-white shadow-2xl ring-2 ring-white/50 active:bg-black"
              title="Close status composer"
              aria-label="Close status composer"
            >
              <X size={20} />
            </button>

            <div className="sticky top-0 z-10 mb-3 flex items-center justify-between gap-3 rounded-t-2xl bg-card px-3 pr-16 pt-3 sm:px-4 sm:pr-16 sm:pt-4">
              <h3 className="min-w-0 flex-1 truncate text-base font-bold text-foreground">New village status</h3>
              <button
                onClick={() => setStatusSettingsOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground hover:bg-muted/80"
                title="Status settings"
                aria-label="Status settings"
              >
                <SlidersHorizontal size={18} />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto px-4 pb-4">
              <div className="relative rounded-2xl p-4 text-white shadow-inner" style={{ background }}>
                {mediaPreview && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearMedia();
                    }}
                    className="absolute right-6 top-6 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black hover:text-red-400 shadow-md ring-1 ring-white/20 transition-all active:scale-90"
                    title="Remove media"
                    aria-label="Remove media"
                  >
                    <Trash2 size={14} />
                  </button>
                )}

                {mediaPreview ? (
                  mediaFile && isVideoFile(mediaFile) ? (
                    <video src={mediaPreview} className="max-h-64 w-full rounded-xl object-contain" controls />
                  ) : mediaFile && isAudioFile(mediaFile) ? (
                    <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl bg-black/25 p-4">
                      <FileAudio size={36} />
                      <audio src={mediaPreview} className="w-full" controls />
                    </div>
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
                  accept="image/*,video/*,audio/*"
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

              <button
                type="button"
                onClick={() => setStatusSettingsOpen(true)}
                className="flex w-full items-center justify-between rounded-2xl border border-border bg-background/80 px-3 py-3 text-left text-sm font-semibold text-foreground"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SlidersHorizontal size={16} className="shrink-0 text-muted-foreground" />
                  <span>Status settings</span>
                </span>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">
                  {excludedUserIds.length ? `${excludedUserIds.length} hidden` : 'Everyone'}
                </span>
              </button>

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
        </div>,
        document.body
      )}

      {statusSettingsOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100000] overflow-y-auto bg-black/70 p-2 backdrop-blur-sm sm:p-3"
          style={{
            paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
            paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
          }}
          onClick={() => setStatusSettingsOpen(false)}
        >
          <div
            className="relative mx-auto my-1 flex max-h-[calc(100dvh-1rem)] max-w-md flex-col rounded-2xl bg-card shadow-2xl sm:my-4 sm:max-h-[calc(100dvh-2rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-t-2xl border-b border-border bg-card px-4 py-3">
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-foreground">Status settings</h3>
                <p className="text-xs text-muted-foreground">Choose who should not see this status</p>
              </div>
              <button
                onClick={() => setStatusSettingsOpen(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground hover:bg-muted/80"
                title="Close status settings"
                aria-label="Close status settings"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto px-4 py-4">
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
                <div className="max-h-[52dvh] space-y-1 overflow-y-auto">
                  {filteredVillageUsers.map((member) => {
                    const checked = excludedUserIds.includes(member.user_id);
                    return (
                      <label key={member.user_id} className="flex items-center justify-between rounded-lg px-2 py-2 text-sm text-foreground hover:bg-muted">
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
                    <p className="px-2 py-2 text-xs text-muted-foreground">Everyone in the village can view this status.</p>
                  )}
                </div>
                {excludedUserIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExcludedUserIds([])}
                    className="mt-3 text-xs font-semibold text-primary"
                  >
                    Clear hidden people
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-border bg-card px-4 py-3">
              <button
                onClick={() => setStatusSettingsOpen(false)}
                className="flex w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {viewerStatus && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[99999] flex h-[100dvh] flex-col overflow-hidden bg-black/95 backdrop-blur-md text-white" onClick={closeViewer}>
          <div className="relative mx-auto flex h-full w-full max-w-md flex-col bg-zinc-950 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div
              className="z-20 flex shrink-0 flex-col gap-3 bg-gradient-to-b from-black/90 via-black/70 to-transparent px-4 pb-6 pt-3 shadow-lg shadow-black/20"
              style={{ paddingTop: 'max(1.25rem, calc(env(safe-area-inset-top) + 0.5rem))' }}
            >
              <div className="h-1 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${viewerProgress}%` }} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-emerald-600 flex items-center justify-center text-white font-bold text-xs flex-shrink-0 ring-1 ring-white/20 overflow-hidden shadow-inner">
                    {viewerStatus.author_is_secret ? (
                      <span className="text-[10px]">VA</span>
                    ) : viewerStatus.profiles?.avatar_url ? (
                      <img src={viewerStatus.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span>{statusAuthorName(viewerStatus, user.id).charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold leading-tight text-white tracking-wide">{statusAuthorName(viewerStatus, user.id)}</p>
                    <p className="flex items-center gap-1.5 truncate text-[11px] text-white/60">
                      <Clock size={11} className="shrink-0" />
                      <span>{formatDistanceToNow(new Date(viewerStatus.created_at), { addSuffix: true })}</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canDeleteStatus(viewerStatus) && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteStatus.mutate(viewerStatus.id);
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-red-500/20 hover:bg-red-500 hover:text-white text-red-400 border border-red-500/20 active:scale-95 transition-all duration-200"
                      title="Delete status"
                      aria-label="Delete status"
                      disabled={deleteStatus.isPending}
                    >
                      {deleteStatus.isPending ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      closeViewer();
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/10 active:scale-95 transition-all duration-200"
                    title="Close status"
                    aria-label="Close status"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 flex flex-col justify-center bg-black relative">
              <div
                className="flex flex-1 items-center justify-center p-4 transition-all"
                style={{ background: viewerStatus.media_url ? '#000000' : viewerStatus.background }}
              >
                {viewerStatus.media_url ? (
                  viewerStatus.media_type === 'video' ? (
                    <video
                      ref={viewerVideoRef}
                      src={viewerStatus.media_url}
                      className="max-h-[75dvh] max-w-full rounded-2xl shadow-xl border border-white/5"
                      controls
                      autoPlay
                      playsInline
                      onTimeUpdate={updateVideoProgress}
                      onLoadedMetadata={updateVideoProgress}
                      onEnded={closeViewer}
                    />
                  ) : viewerStatus.media_type === 'audio' ? (
                    <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl bg-white/5 border border-white/10 p-5 shadow-2xl backdrop-blur-md">
                      <div className="h-16 w-16 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                        <FileAudio size={32} />
                      </div>
                      <audio
                        src={viewerStatus.media_url}
                        className="w-full"
                        controls
                        autoPlay
                        onTimeUpdate={(event) => {
                          const audio = event.currentTarget;
                          if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
                          setViewerProgress(Math.min(100, (audio.currentTime / audio.duration) * 100));
                        }}
                        onEnded={closeViewer}
                      />
                    </div>
                  ) : (
                    <div
                      className="flex h-[75dvh] w-full max-w-md touch-none items-center justify-center overflow-hidden"
                      onTouchStart={handleImageTouchStart}
                      onTouchMove={handleImageTouchMove}
                      onTouchEnd={handleImageTouchEnd}
                      onDoubleClick={() => (imageZoom > 1 ? resetImageZoom() : adjustImageZoom(2))}
                    >
                      <img
                        src={viewerStatus.media_url}
                        alt=""
                        className="h-full w-full select-none object-contain rounded-lg"
                        draggable={false}
                        style={{
                          transform: `translate(${imagePan.x}px, ${imagePan.y}px) scale(${imageZoom})`,
                          transformOrigin: 'center',
                        }}
                      />
                    </div>
                  )
                ) : (
                  <p className="break-words px-4 text-center text-3xl font-extrabold leading-normal tracking-tight text-white drop-shadow-md select-none max-w-xs">
                    {viewerStatus.content}
                  </p>
                )}
              </div>

              {viewerStatus.content && viewerStatus.media_url && (
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 pt-12 text-center">
                  <p className="text-sm font-semibold text-white drop-shadow-sm max-w-sm mx-auto leading-relaxed">
                    {viewerStatus.content}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-4 bg-black px-4 pb-6 pt-4 border-t border-white/5" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
              <div className="flex flex-wrap justify-center items-center gap-3">
                {STATUS_REACTIONS.map((reaction) => (
                  <button
                    key={reaction}
                    onClick={(e) => {
                      e.stopPropagation();
                      reactStatus.mutate({ statusId: viewerStatus.id, reaction });
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/5 hover:border-white/10 active:scale-90 transition-all text-xl duration-200 shadow-md hover:shadow-white/5"
                  >
                    {reaction}
                  </button>
                ))}
              </div>

              {canSeeInsights && (
                <div className="rounded-2xl bg-white/5 border border-white/10 p-4 shadow-inner">
                  <div className="mb-3 flex items-center justify-between text-xs text-white/60 font-semibold uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Eye size={14} className="text-emerald-400" />
                      <span>Viewed by {viewerInsights?.views.length ?? 0}</span>
                    </span>
                    <span>{viewerInsights?.reactions.length ?? 0} reactions</span>
                  </div>
                  <div className="max-h-32 space-y-2 overflow-y-auto text-xs pr-1 scrollbar-thin scrollbar-thumb-white/10">
                    {(viewerInsights?.views ?? []).map((view) => {
                      const userReaction = viewerInsights?.reactions.find((reaction) => reaction.user_id === view.user_id)?.reaction;
                      return (
                        <div key={view.user_id} className="flex items-center justify-between rounded-xl bg-white/5 border border-white/5 px-3 py-2 transition-colors hover:bg-white/10">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="h-6 w-6 rounded-full bg-emerald-600/30 flex items-center justify-center text-[10px] text-white font-bold shrink-0 overflow-hidden ring-1 ring-white/10">
                              {view.profiles?.avatar_url ? (
                                <img src={view.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <span>{(view.profiles?.full_name ?? 'V').charAt(0).toUpperCase()}</span>
                              )}
                            </div>
                            <span className="truncate text-white font-medium">{view.profiles?.full_name ?? 'Village member'}</span>
                          </div>
                          {userReaction && (
                            <span className="text-sm bg-white/10 rounded-full px-1.5 py-0.5 leading-none shrink-0">{userReaction}</span>
                          )}
                        </div>
                      );
                    })}
                    {(viewerInsights?.views ?? []).length === 0 && (
                      <p className="text-white/40 text-center py-2 italic">No views yet</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
