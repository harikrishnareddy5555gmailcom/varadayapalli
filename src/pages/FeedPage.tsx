import React, { useMemo, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { useSearchParams } from 'react-router-dom';
import {
  Heart, MessageCircle, Share2, MapPin, MoreHorizontal,
  Send, Pin, Megaphone, Trash2, Flag,
  Loader2, X, ImagePlus, Search, SlidersHorizontal, ArrowLeft, ChevronLeft, ChevronRight,
  Sparkles, Users, Images, Clock3, ChevronDown, ChevronUp, ZoomIn, ZoomOut, RotateCcw
} from 'lucide-react';
import { supabase } from '@/services/supabaseService';
import { uploadFile } from '@/services/storageService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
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
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { broadcastVillageNotification, buildNotificationPath } from '@/lib/notifications';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { buildPublicPostShareUrl } from '@/lib/shareLinks';
import { useVillageNotificationSettings } from '@/hooks/useVillageNotificationSettings';
import { compressImages } from '@/lib/imageCompression';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import { getVideoThumbnailUrl } from '@/lib/utils';
import { AppleEmoji, QUICK_EMOJI_ITEMS, RichEmojiText } from '@/lib/commentUtils';
import { Video, Play } from 'lucide-react';
import { useTranslation } from '@/contexts/LanguageContext';
import { addToOfflineQueue, registerOfflineSync } from '@/lib/offlineQueue';
import { translateContent } from '@/services/aiService';
import { ReportModal } from '@/components/ReportModal';

// ---- Types ----
interface PostWithAuthor {
  id: string;
  content: string;
  post_type: string;
  media_urls: string[] | null;
  location_tag: string | null;
  is_pinned: boolean;
  is_announcement: boolean;
  is_deleted?: boolean;
  likes_count: number;
  comments_count: number;
  created_at: string;
  author_id: string;
  profiles: {
    full_name: string;
    avatar_url: string | null;
    occupation: string | null;
  } | null;
  liked_by_user?: boolean;
}

type FeedFilter = 'all' | 'announcement' | 'media' | 'text' | 'pinned';
type FeedSort = 'pinned_newest' | 'newest' | 'oldest' | 'likes' | 'comments';

// ---- Create Post Component ----
// Helper to detect if a URL is a video
function isVideo(u: string | null | undefined): boolean {
  if (!u) return false;
  return (
    u.includes('/video/upload/') ||
    u.includes('/video/') ||
    /\.(mp4|mov|webm|ogg|m4v|mkv|avi|3gp)(\?|$)/i.test(u) ||
    u.includes('resource_type=video')
  );
}

// Inline video thumbnail component with fallback
const FeedVideoThumbnail: React.FC<{ url: string; className?: string; onClick?: () => void }> = ({ url, className = '', onClick }) => {
  const [err, setErr] = useState(false);
  return (
    <div className={cn("relative overflow-hidden cursor-pointer group bg-black w-full h-full", className)} onClick={onClick}>
      {err ? (
        <video src={url} className="h-full w-full object-cover opacity-85" muted preload="metadata" playsInline />
      ) : (
        <img
          src={getVideoThumbnailUrl(url, 600)}
          alt="Video preview"
          className="h-full w-full object-cover opacity-85 group-hover:scale-[1.03] transition-transform duration-500"
          loading="lazy"
          onError={() => setErr(true)}
        />
      )}
      <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/35 transition-colors pointer-events-none">
        <div className="w-12 h-12 rounded-full bg-white/90 shadow-xl flex items-center justify-center group-hover:scale-110 transition-transform">
          <Play size={20} className="text-gray-900 ml-0.5 fill-gray-900" />
        </div>
      </div>
    </div>
  );
};

const CreatePost: React.FC = () => {
  const { t } = useTranslation();
  const [content, setContent] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [showLocation, setShowLocation] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'optimizing' | 'uploading'>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, profile, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const { data: notificationSettings } = useVillageNotificationSettings();
  const feedDisplayName = notificationSettings?.feed_display_name || 'Village Updates';

  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';

  const waitForOnline = () =>
    new Promise<void>((resolve) => {
      if (navigator.onLine) {
        resolve();
        return;
      }
      const onOnline = () => {
        window.removeEventListener('online', onOnline);
        resolve();
      };
      window.addEventListener('online', onOnline, { once: true });
    });

  const uploadWithRetry = async (file: File, maxAttempts = 4): Promise<string> => {
    let attempt = 0;
    let lastError: unknown = null;

    while (attempt < maxAttempts) {
      attempt += 1;
      if (!navigator.onLine) {
        toast.info('No internet. Waiting to continue upload...');
        await waitForOnline();
        toast.success('Back online. Resuming upload...');
      }

      try {
        const url = await uploadFile(file, () => {});
        if (!url || typeof url !== 'string') {
          throw new Error('Upload returned invalid URL');
        }
        return url;
      } catch (error) {
        lastError = error;
        if (attempt >= maxAttempts) break;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Image upload failed');
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 4); // max 4 images
    if (!files.length) return;
    setImageFiles(prev => [...prev, ...files].slice(0, 4));
    const newPreviews = files.map(f => URL.createObjectURL(f));
    setImagePreviews(prev => [...prev, ...newPreviews].slice(0, 4));
    e.target.value = '';
  };

  const removeImage = (index: number) => {
    URL.revokeObjectURL(imagePreviews[index]);
    setImageFiles(f => f.filter((_, i) => i !== index));
    setImagePreviews(p => p.filter((_, i) => i !== index));
  };

  const uploadMediaFiles = async (): Promise<string[]> => {
    if (!imageFiles.length) return [];
    const urls: string[] = [];

    for (const file of imageFiles) {
      if (file.type.startsWith('video/')) {
        try {
          const { file: compVideo } = await StatusCompressionService.compressVideo(
            file,
            undefined,
            undefined,
            undefined,
            undefined,
            'standard',
            `feed_${Date.now()}`
          );
          const url = await uploadWithRetry(compVideo);
          urls.push(url);
        } catch (vErr) {
          console.warn('[VME][FEED] Video compression fallback:', vErr);
          const url = await uploadWithRetry(file);
          urls.push(url);
        }
      } else {
        const [compImg] = await compressImages([file], 'post');
        const url = await uploadWithRetry(compImg || file);
        urls.push(url);
      }
    }
    return urls;
  };

  const createMutation = useMutation({
    mutationFn: async ({ isAnnouncement }: { isAnnouncement?: boolean }) => {
      if (!currentVillage || !user) throw new Error('No village selected');
      setUploading(true);
      try {
        const mediaUrls = await uploadMediaFiles();
        const hasVideo = imageFiles.some(f => f.type.startsWith('video/'));
        const payload = {
          village_id: currentVillage.id,
          author_id: user.id,
          content,
          post_type: mediaUrls.length > 0 ? (hasVideo ? 'video' : 'image') : 'text',
          location_tag: locationTag || null,
          is_announcement: isAnnouncement ?? false,
          is_pinned: isAnnouncement ?? false,
          media_urls: mediaUrls.length > 0 ? mediaUrls : null,
        };

        const { data, error } = await (supabase.from('posts') as any)
          .insert(payload)
          .select('*, profiles!posts_author_id_profiles_fkey(full_name, avatar_url, occupation)')
          .single();

        if (error) throw error;

        try {
          await broadcastVillageNotification({
            villageId: currentVillage.id,
            title: isAnnouncement ? 'New announcement' : `New ${feedDisplayName} post`,
            message: `${profile?.full_name ?? 'Someone'} shared ${isAnnouncement ? 'an announcement' : 'a post'} in ${feedDisplayName}.`,
            type: isAnnouncement ? 'announcement' : 'general',
            actionUrl: buildNotificationPath('/feed', 'post', data.id),
            referenceId: data.id,
            excludeUserId: user.id,
          });
        } catch (notifErr) {
          console.warn('Post notification broadcast warning:', notifErr);
        }

        return data as PostWithAuthor;
      } finally {
        setUploading(false);
      }
    },
    onSuccess: (newPost) => {
      imagePreviews.forEach((src) => URL.revokeObjectURL(src));
      setContent('');
      setLocationTag('');
      setShowLocation(false);
      setImageFiles([]);
      setImagePreviews([]);
      queryClient.setQueryData<PostWithAuthor[]>(
        ['posts', currentVillage?.id],
        (prev = []) => [{ ...newPost, liked_by_user: false }, ...prev]
      );
      queryClient.invalidateQueries({ queryKey: ['posts', currentVillage?.id] });
      toast.success(t('postPublished'));
    },
    onError: (err: Error) => {
      setUploading(false);
      toast.error(err.message || 'Failed to create post');
    },
  });

  const handlePost = (isAnnouncement = false) => {
    if (!content.trim() && imageFiles.length === 0) return toast.error(t('writeOrAddImage'));
    createMutation.mutate({ isAnnouncement });
  };

  const isPending = createMutation.isPending || uploading;

  return (
    <div className="mb-5 overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
      {/* Top row: avatar + textarea */}
      <div className="flex gap-3 px-3 pt-3">
        <Avatar className="h-8 w-8 flex-shrink-0 mt-0.5">
          <AvatarImage src={profile?.avatar_url ?? ''} />
          <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
            {profile?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
          </AvatarFallback>
        </Avatar>
        <Textarea
          placeholder={t('shareSomething')}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="min-h-[72px] flex-1 resize-none rounded-xl border border-border/50 bg-muted/30 px-3 py-2 text-sm leading-relaxed focus-visible:ring-1 focus-visible:ring-primary/40"
        />
      </div>

      {/* Location input (inline, compact) */}
      {showLocation && (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-1.5">
          <MapPin size={13} className="text-primary flex-shrink-0" />
          <input
            type="text"
            placeholder={`${t('location')} tag…`}
            value={locationTag}
            onChange={(e) => setLocationTag(e.target.value)}
            className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
          />
          <button onClick={() => setShowLocation(false)} className="text-muted-foreground hover:text-foreground">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Image previews — small horizontal strip */}
      {imagePreviews.length > 0 && (
        <div className="mx-3 mt-2 flex gap-2 overflow-x-auto pb-0.5">
          {imagePreviews.map((src, i) => (
            <div key={i} className="relative flex-shrink-0">
              <img src={src} alt="" className="h-16 w-16 rounded-lg object-cover border border-border/60" />
              <button
                onClick={() => removeImage(i)}
                className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground/80 text-background hover:bg-foreground"
              >
                <X size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Upload progress bar */}
      {uploading && (
        <div className="mx-3 mt-2 p-2.5 rounded-xl bg-muted/50 border border-border/50 space-y-1.5 animate-in fade-in">
          <div className="flex items-center justify-between text-xs">
            <span className={cn("font-medium", uploadStage === 'optimizing' ? "text-cyan-500 dark:text-cyan-400" : "text-primary")}>
              {uploadStage === 'optimizing' ? `⚡ Optimizing video (${uploadProgress}%)` : `☁️ Uploading to cloud (${uploadProgress}%)`}
            </span>
            <span className="font-mono text-muted-foreground text-[11px]">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
            <div
              className={cn("h-full transition-all duration-200 rounded-full", uploadStage === 'optimizing' ? "bg-gradient-to-r from-cyan-500 to-blue-500" : "bg-primary")}
              style={{ width: `${Math.max(5, uploadProgress)}%` }}
            />
          </div>
        </div>
      )}

      {/* Bottom toolbar */}
      <div className="flex items-center gap-1.5 px-3 py-2 mt-1">
        {/* Icon tools */}
        <button
          onClick={() => setShowLocation(!showLocation)}
          title={t('location')}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover-3d-button",
            showLocation ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <MapPin size={15} />
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={imagePreviews.length >= 4}
          title={`${t('photos')} (max 4)`}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover-3d-button",
            imagePreviews.length >= 4
              ? "cursor-not-allowed text-muted-foreground/40"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <ImagePlus size={15} />
        </button>
        {imagePreviews.length > 0 && (
          <span className="text-[11px] text-muted-foreground">{imagePreviews.length}/4</span>
        )}
        <input ref={fileInputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={handleImageSelect} />

        {/* Spacer */}
        <div className="flex-1" />

        {/* Action buttons — compact */}
        {isAdmin && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 hover-3d-button rounded-lg border-amber-300/60 bg-amber-50 px-2.5 text-[11px] font-medium text-amber-700 hover:bg-amber-100"
            onClick={() => handlePost(true)}
            loading={isPending}
            loadingText={uploading ? t('uploading') : t('posting')}
          >
            <Megaphone size={12} className="mr-1" />
            {t('announce')}
          </Button>
        )}
        <Button
          size="sm"
          className="h-7 btn-primary-gradient hover-3d-button rounded-lg px-3 text-[11px] font-medium"
          onClick={() => handlePost(false)}
          disabled={isPending || (!content.trim() && imageFiles.length === 0)}
        >
          {isPending ? (
            <><Loader2 size={11} className="animate-spin mr-1" />{uploading ? t('uploading') : t('posting')}</>
          ) : (
            <><Send size={11} className="mr-1" />{t('publishToFeed')}</>
          )}
        </Button>
      </div>
    </div>
  );
};

const QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

function formatInstaTime(dateLike?: string | Date | null): string {
  if (!dateLike) return '';
  const date = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(date.getTime())) return '';
  const diffSecs = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSecs < 60) return 'now';
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 52) return `${diffWeeks}w`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y`;
}

interface CommentItem {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  parent_id?: string | null;
  profiles?: { full_name?: string | null; avatar_url?: string | null } | null;
  replies: CommentItem[];
}

function buildCommentThreads(rawComments: any[]): CommentItem[] {
  const threads: CommentItem[] = [];
  const commentMap = new Map<string, CommentItem>();

  for (const c of rawComments) {
    commentMap.set(c.id, { ...c, replies: [] });
  }

  function findRoot(parentId: string): CommentItem | null {
    let curr = commentMap.get(parentId);
    while (curr && curr.parent_id && commentMap.has(curr.parent_id)) {
      curr = commentMap.get(curr.parent_id);
    }
    return curr ?? null;
  }

  for (const c of rawComments) {
    const wrapped = commentMap.get(c.id)!;

    if (c.parent_id && commentMap.has(c.parent_id)) {
      const root = findRoot(c.parent_id);
      if (root && root.id !== wrapped.id) {
        root.replies.push(wrapped);
        continue;
      }
    }

    let matchedParent: CommentItem | null = null;
    const isMention = typeof c.content === 'string' && c.content.trim().startsWith('@');
    if (isMention) {
      for (const candidate of threads) {
        const candName = (candidate.profiles?.full_name || '').toLowerCase();
        if (candName && c.content.toLowerCase().includes(candName)) {
          matchedParent = candidate;
          break;
        }
      }
    }

    if (matchedParent) {
      matchedParent.replies.push(wrapped);
    } else {
      threads.push(wrapped);
    }
  }

  return threads;
}

// Cached status for comment_likes table availability
let commentLikesTableAvailable: boolean | null = (() => {
  try {
    if (typeof localStorage !== 'undefined') {
      if (localStorage.getItem('missing_table_comment_likes') === 'true') return false;
      if (localStorage.getItem('table_available_comment_likes') === 'true') return true;
    }
  } catch {}
  return null;
})();

// ---- Post Card Component ----
const PostCard: React.FC<{ post: PostWithAuthor; villageId?: string; highlighted?: boolean }> = React.memo(({ post, villageId, highlighted = false }) => {
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; authorName: string; rootCommentId: string } | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [visibleReplyCounts, setVisibleReplyCounts] = useState<Record<string, number>>({});
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set<string>();
    try {
      const stored = localStorage.getItem(`vc_liked_comments_${user?.id || 'anon'}`);
      return stored ? new Set<string>(JSON.parse(stored)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });
  const [commentLikeCounts, setCommentLikeCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    try {
      const stored = localStorage.getItem(`vc_liked_comments_${user.id}`);
      if (stored) {
        const arr = JSON.parse(stored);
        if (Array.isArray(arr) && arr.length > 0) {
          setLikedCommentIds(prev => new Set([...prev, ...arr]));
        }
      }
    } catch {}
  }, [user?.id]);

  const commentInputRef = useRef<HTMLInputElement>(null);
  const commentSectionRef = useRef<HTMLDivElement>(null);

  const toggleCommentLike = async (commentId: string) => {
    const isCurrentlyLiked = likedCommentIds.has(commentId);
    const willLike = !isCurrentlyLiked;

    // 1. Optimistic state update + immediate localStorage persist
    setLikedCommentIds(prev => {
      const next = new Set(prev);
      if (willLike) next.add(commentId);
      else next.delete(commentId);
      try {
        localStorage.setItem(`vc_liked_comments_${user?.id || 'anon'}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    setCommentLikeCounts(prev => {
      const current = prev[commentId] ?? 0;
      return {
        ...prev,
        [commentId]: willLike ? current + 1 : Math.max(0, current - 1),
      };
    });

    // 2. Persist to Supabase comment_likes only if table is accessible
    if (!user?.id || commentLikesTableAvailable === false) return;
    try {
      if (willLike) {
        const { error } = await (supabase as any)
          .from('comment_likes')
          .upsert({ comment_id: commentId, user_id: user.id }, { onConflict: 'comment_id,user_id' });
        if (error && (error.code === '42P01' || error.status === 403 || error.code === 'PGRST301')) {
          commentLikesTableAvailable = false;
          try {
            localStorage.setItem('missing_table_comment_likes', 'true');
            localStorage.removeItem('table_available_comment_likes');
          } catch {}
        }
      } else {
        const { error } = await (supabase as any)
          .from('comment_likes')
          .delete()
          .eq('comment_id', commentId)
          .eq('user_id', user.id);
        if (error && (error.code === '42P01' || error.status === 403 || error.code === 'PGRST301')) {
          commentLikesTableAvailable = false;
          try {
            localStorage.setItem('missing_table_comment_likes', 'true');
            localStorage.removeItem('table_available_comment_likes');
          } catch {}
        }
      }
    } catch {
      commentLikesTableAvailable = false;
      try {
        localStorage.setItem('missing_table_comment_likes', 'true');
        localStorage.removeItem('table_available_comment_likes');
      } catch {}
    }
  };

  const handleToggleComments = () => {
    if (!showComments) {
      setShowComments(true);
      setTimeout(() => {
        commentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        commentInputRef.current?.focus();
      }, 150);
    } else {
      setShowComments(false);
    }
  };

  const parseCommentContent = (content: string) => {
    if (typeof content !== 'string' || !content.startsWith('@')) {
      return { isReply: false, mention: null, body: content || '' };
    }
    // Format 1: "@Full Name: message"
    const colonMatch = content.match(/^@([^:\n]+):\s*(.*)$/s);
    if (colonMatch) {
      return { isReply: true, mention: `@${colonMatch[1].trim()}`, body: colonMatch[2] };
    }
    // Format 2: "@Full Name message" (handles spaces in name)
    const trimmed = content.slice(1);
    const lastSpace = trimmed.lastIndexOf(' ');
    if (lastSpace > 0) {
      const candidateName = trimmed.slice(0, lastSpace).trim();
      const candidateBody = trimmed.slice(lastSpace + 1).trim();
      return { isReply: true, mention: `@${candidateName}`, body: candidateBody };
    }
    return { isReply: true, mention: `@${trimmed}`, body: '' };
  };
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const { language } = useTranslation();
  const isPostTelugu = useMemo(() => /[\u0C00-\u0C7F]/.test(post.content || ''), [post.content]);

  const handleTranslate = async () => {
    if (showTranslation) {
      setShowTranslation(false);
      return;
    }
    if (translatedText && translatedText.trim() !== post.content.trim()) {
      setShowTranslation(true);
      return;
    }

    setTranslating(true);
    try {
      const targetLang = isPostTelugu ? 'en' : 'te';
      const translation = await translateContent(post.content, targetLang);
      if (!translation || translation.trim() === post.content.trim()) {
        const busyMsg = isPostTelugu
          ? 'అనువాద సేవ ప్రస్తుతం రద్దీగా ఉంది. దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి.'
          : 'Translation service is currently busy. Please try again after some time.';
        toast.error(busyMsg);
        return;
      }
      setTranslatedText(translation);
      setShowTranslation(true);
    } catch {
      const busyMsg = isPostTelugu
        ? 'అనువాద సేవ ప్రస్తుతం రద్దీగా ఉంది. దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి.'
        : 'Translation service is currently busy. Please try again after some time.';
      toast.error(busyMsg);
    } finally {
      setTranslating(false);
    }
  };

  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';
  const isSuperAdminOrAdmin = role === 'admin' || role === 'super_admin';
  const isAuthor = user?.id === post.author_id;

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    contentType: 'post' | 'comment';
    contentId: string;
    contentSnippet: string;
    reportedUserId?: string | null;
  } | null>(null);

  const likeMutation = useMutation({
    mutationFn: async () => {
      const sb = supabase as any;
      const shouldLike = !post.liked_by_user;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        addToOfflineQueue('like', { postId: post.id, userId: user!.id, shouldLike });
        return;
      }

      if (post.liked_by_user) {
        const { error } = await sb.from('likes').delete().eq('post_id', post.id).eq('user_id', user!.id);
        if (error) throw error;
      } else {
        const { error } = await sb
          .from('likes')
          .upsert({ post_id: post.id, user_id: user!.id }, { onConflict: 'post_id,user_id', ignoreDuplicates: false });
        if (error) throw error;
      }
    },
    onMutate: async () => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['posts', villageId] });
      
      // Snapshot previous data
      const previousPosts = queryClient.getQueryData<PostWithAuthor[]>(['posts', villageId]);
      
      // Optimistic update
      queryClient.setQueryData<PostWithAuthor[]>(
        ['posts', villageId],
        (prevPosts = []) =>
          prevPosts.map(p =>
            p.id === post.id
              ? {
                  ...p,
                  likes_count: post.liked_by_user ? Math.max(0, (p.likes_count ?? 1) - 1) : (p.likes_count ?? 0) + 1,
                  liked_by_user: !post.liked_by_user,
                }
              : p
          )
      );
      
      return { previousPosts };
    },
    onSuccess: () => {
      // Keep optimistic UI intact without aggressive 50-post re-fetching on slow network
    },
    onError: (_err, _variables, context) => {
      // Revert to previous data on error
      if (context?.previousPosts) {
        queryClient.setQueryData(['posts', villageId], context.previousPosts);
      }
      toast.error('Failed to update like. Please try again.');
    },
  });

  const commentMutation = useMutation({
    mutationFn: async () => {
      const trimmed = commentText.trim();
      if (!trimmed) throw new Error('Empty comment');

      const fullContent = trimmed;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        addToOfflineQueue('comment', { postId: post.id, authorId: user!.id, content: fullContent });
        setCommentText('');
        setReplyTo(null);
        return;
      }

      const commentPayload: any = {
        post_id: post.id,
        author_id: user!.id,
        content: fullContent,
      };
      if (replyTo?.rootCommentId) {
        commentPayload.parent_id = replyTo.rootCommentId;
      }

      try {
        const { error } = await (supabase as any).from('comments').insert(commentPayload);
        if (error) throw error;
      } catch (err: any) {
        if (commentPayload.parent_id && (err?.code === 'PGRST204' || err?.message?.includes('parent_id') || err?.status === 400)) {
          const fallback = { ...commentPayload };
          delete fallback.parent_id;
          const { error: fallbackError } = await (supabase as any).from('comments').insert(fallback);
          if (fallbackError) throw fallbackError;
        } else {
          throw err;
        }
      }
    },
    onMutate: async () => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['posts', villageId] });
      
      // Snapshot previous data
      const previousPosts = queryClient.getQueryData<PostWithAuthor[]>(['posts', villageId]);
      
      // Optimistic update
      queryClient.setQueryData<PostWithAuthor[]>(
        ['posts', villageId],
        (prevPosts = []) =>
          prevPosts.map(p =>
            p.id === post.id
              ? { ...p, comments_count: (p.comments_count ?? 0) + 1 }
              : p
          )
      );
      
      return { previousPosts };
    },
    onSuccess: () => {
      const activeRoot = replyTo?.rootCommentId;
      setCommentText('');
      setReplyTo(null);
      if (activeRoot) {
        setExpandedThreads(prev => ({ ...prev, [activeRoot]: true }));
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      queryClient.invalidateQueries({ queryKey: ['comments', post.id] });
      queryClient.refetchQueries({ queryKey: ['comments', post.id] });
      // Keep post comments_count synchronized in cache
      queryClient.setQueryData<PostWithAuthor[]>(['posts', villageId], prevPosts =>
        (prevPosts ?? []).map(p =>
          p.id === post.id ? { ...p, comments_count: (p.comments_count ?? 0) + 1 } : p
        )
      );
      toast.success('Comment added');
    },
    onError: (_err, _variables, context) => {
      // Revert to previous data on error
      if (context?.previousPosts) {
        queryClient.setQueryData(['posts', villageId], context.previousPosts);
      }
      toast.error('Failed to add comment. Please try again.');
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: async (commentId: string) => {
      const { error } = await (supabase as any).from('comments').update({ is_deleted: true }).eq('id', commentId);
      if (error) throw error;
    },
    onMutate: async (commentId: string) => {
      await queryClient.cancelQueries({ queryKey: ['comments', post.id] });
      await queryClient.cancelQueries({ queryKey: ['posts', villageId] });

      const previousComments = queryClient.getQueryData<any[]>(['comments', post.id]);
      const previousPosts = queryClient.getQueryData<PostWithAuthor[]>(['posts', villageId]);

      queryClient.setQueryData<any[]>(['comments', post.id], prev =>
        (prev ?? []).filter(comment => comment.id !== commentId)
      );

      queryClient.setQueryData<PostWithAuthor[]>(['posts', villageId], prevPosts =>
        (prevPosts ?? []).map(p =>
          p.id === post.id ? { ...p, comments_count: Math.max(0, (p.comments_count ?? 1) - 1) } : p
        )
      );

      return { previousComments, previousPosts };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', post.id] });
      // Keep post comments_count synchronized in cache
      queryClient.setQueryData<PostWithAuthor[]>(['posts', villageId], prevPosts =>
        (prevPosts ?? []).map(p =>
          p.id === post.id ? { ...p, comments_count: Math.max(0, (p.comments_count ?? 1) - 1) } : p
        )
      );
      toast.success('Comment deleted');
    },
    onError: (_error, _variables, context) => {
      if (context?.previousComments) {
        queryClient.setQueryData(['comments', post.id], context.previousComments);
      }
      if (context?.previousPosts) {
        queryClient.setQueryData(['posts', villageId], context.previousPosts);
      }
      toast.error('Unable to delete comment. Please retry.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Please sign in again.');

      const { data, error } = await supabase.functions.invoke('post-delete', {
        body: { postId: post.id, action: 'soft_delete' },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      if (error) {
        // Fallback to direct client update if edge function is unreachable
        const { error: sbErr } = await (supabase as any)
          .from('posts')
          .update({ is_deleted: true })
          .eq('id', post.id);
        if (sbErr) throw sbErr;
      } else if (data?.error) {
        throw new Error(data.error);
      }
    },
    onSuccess: () => {
      setShowDeleteConfirm(false);
      queryClient.invalidateQueries({ queryKey: ['posts', villageId] });
      queryClient.invalidateQueries({ queryKey: ['deleted-posts', villageId] });
      toast.success('Deleted successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Unable to delete post. Please retry.');
    },
  });

  const { data: commentsResult } = useQuery({
    queryKey: ['comments', post.id, user?.id],
    enabled: showComments,
    queryFn: async () => {
      const { data: commentsList, error } = await (supabase as any)
        .from('comments')
        .select('*, profiles!comments_author_id_profiles_fkey(full_name, avatar_url)')
        .eq('post_id', post.id)
        .eq('is_deleted', false)
        .order('created_at');

      if (error) throw error;
      const loadedComments = commentsList ?? [];
      const commentIds = loadedComments.map((c: any) => c.id);

      const serverLikedIds: string[] = [];
      const serverCounts: Record<string, number> = {};

      if (commentIds.length > 0 && commentLikesTableAvailable !== false) {
        try {
          const { data: likesData, error: likesError } = await (supabase as any)
            .from('comment_likes')
            .select('comment_id, user_id')
            .in('comment_id', commentIds);

          if (likesError) {
            if (likesError.code === '42P01' || likesError.status === 403 || likesError.code === 'PGRST301' || likesError.message?.includes('403')) {
              commentLikesTableAvailable = false;
              try {
                localStorage.setItem('missing_table_comment_likes', 'true');
                localStorage.removeItem('table_available_comment_likes');
              } catch {}
            }
          } else if (likesData && Array.isArray(likesData)) {
            commentLikesTableAvailable = true;
            try {
              localStorage.setItem('table_available_comment_likes', 'true');
              localStorage.removeItem('missing_table_comment_likes');
            } catch {}
            for (const row of likesData) {
              serverCounts[row.comment_id] = (serverCounts[row.comment_id] || 0) + 1;
              if (user?.id && row.user_id === user.id) {
                serverLikedIds.push(row.comment_id);
              }
            }
          }
        } catch {
          commentLikesTableAvailable = false;
          try {
            localStorage.setItem('missing_table_comment_likes', 'true');
            localStorage.removeItem('table_available_comment_likes');
          } catch {}
        }
      }

      return {
        comments: loadedComments,
        serverLikedIds,
        serverCounts,
      };
    },
  });

  const comments = commentsResult?.comments ?? [];

  useEffect(() => {
    if (commentsResult?.serverLikedIds && commentsResult.serverLikedIds.length > 0) {
      setLikedCommentIds(prev => {
        const next = new Set(prev);
        commentsResult.serverLikedIds.forEach(id => next.add(id));
        try {
          localStorage.setItem(`vc_liked_comments_${user?.id || 'anon'}`, JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      });
    }
    if (commentsResult?.serverCounts) {
      setCommentLikeCounts(prev => ({ ...prev, ...commentsResult.serverCounts }));
    }
  }, [commentsResult, user?.id]);

  const commentThreads = useMemo(() => buildCommentThreads(comments), [comments]);

  const mediaUrls = post.media_urls ?? [];
  const lightboxSrc = lightboxIndex !== null ? mediaUrls[lightboxIndex] ?? null : null;

  const showControls = false;
  const pinchStartDistance = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const lastTapTime = useRef(0);
  const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const draggedDuringPointer = useRef(false);

  const clampZoom = (value: number) => Math.min(4, Math.max(1, Number(value.toFixed(2))));

  const resetViewport = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setIsDragging(false);
    dragStart.current = null;
    draggedDuringPointer.current = false;
    pinchStartDistance.current = null;
    pinchStartZoom.current = 1;
  };

  const openLightboxAt = (index: number) => {
    setLightboxIndex(index);
    resetViewport();
  };

  const shiftLightbox = (direction: number) => {
    if (mediaUrls.length === 0) return;
    const currentIndex = lightboxIndex ?? 0;
    openLightboxAt((currentIndex + direction + mediaUrls.length) % mediaUrls.length);
  };

  const resetLightbox = () => {
    setLightboxIndex(null);
    resetViewport();
  };

  useOverlayBackNavigation(!!lightboxSrc, resetLightbox, 'feed-lightbox');

  const toggleZoom = () => {
    setZoomLevel((current) => {
      const next = current > 1 ? 1 : 2;
      if (next === 1) {
        setPanOffset({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const handleImagePointerUp = () => {
    const now = Date.now();
    if (now - lastTapTime.current < 280) {
      toggleZoom();
    }
    lastTapTime.current = now;
  };

  useEffect(() => {
    if (lightboxIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        resetLightbox();
        return;
      }

      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoomLevel((current) => clampZoom(current + 0.25));
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setZoomLevel((current) => clampZoom(current - 0.25));
        return;
      }
      if (event.key === '0') {
        event.preventDefault();
        resetViewport();
        return;
      }

      if (mediaUrls.length <= 1) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        shiftLightbox(-1);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        shiftLightbox(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clampZoom, lightboxIndex, mediaUrls.length]);

  useEffect(() => {
    if (zoomLevel <= 1 && (panOffset.x !== 0 || panOffset.y !== 0)) {
      setPanOffset({ x: 0, y: 0 });
    }
  }, [panOffset.x, panOffset.y, zoomLevel]);

  return (
    <>
      {/* ── Gallery Lightbox rendered in a portal so it is NEVER clipped ── */}
      {lightboxSrc && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: '#000',
            display: 'flex',
            flexDirection: 'column',
            height: '100dvh',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          onClick={resetLightbox}
        >
          {/* Top bar */}
          <div
            style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar className="h-7 w-7 ring-1 ring-white/20">
                <AvatarImage src={post.profiles?.avatar_url ?? ''} />
                <AvatarFallback className="bg-primary/60 text-white text-[10px] font-bold">
                  {post.profiles?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                </AvatarFallback>
              </Avatar>
              <div>
                <p style={{ color: '#fff', fontSize: 13, fontWeight: 600, lineHeight: 1 }}>{post.profiles?.full_name ?? 'Village member'}</p>
                {mediaUrls.length > 1 && (
                  <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 3 }}>{(lightboxIndex ?? 0) + 1} / {mediaUrls.length}</p>
                )}
              </div>
            </div>
            <button
              onClick={resetLightbox}
              style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>

          {/* Image fill area */}
          <div
            style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
            onClick={e => e.stopPropagation()}
          >
            {mediaUrls.length > 1 && (
              <button
                onClick={e => { e.stopPropagation(); shiftLightbox(-1); }}
                style={{ position: 'absolute', left: 12, zIndex: 10, width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                aria-label="Previous"
              >
                <ChevronLeft size={20} />
              </button>
            )}

            <img
              key={lightboxSrc}
              src={lightboxSrc}
              alt=""
              draggable={false}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                width: 'auto',
                height: 'auto',
                objectFit: 'contain',
                display: 'block',
                userSelect: 'none',
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`,
                transformOrigin: 'center center',
                transition: isDragging ? 'none' : 'transform 0.18s ease-out',
                cursor: zoomLevel > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
                touchAction: zoomLevel > 1 ? 'none' : 'manipulation',
              }}
              onPointerDown={e => {
                if (zoomLevel <= 1) return;
                draggedDuringPointer.current = false;
                dragStart.current = { x: e.clientX, y: e.clientY, panX: panOffset.x, panY: panOffset.y };
                setIsDragging(true);
              }}
              onPointerMove={e => {
                if (!dragStart.current || zoomLevel <= 1) return;
                const dx = e.clientX - dragStart.current.x;
                const dy = e.clientY - dragStart.current.y;
                if (Math.abs(dx) > 2 || Math.abs(dy) > 2) draggedDuringPointer.current = true;
                setPanOffset({ x: dragStart.current.panX + dx, y: dragStart.current.panY + dy });
              }}
              onPointerUp={() => {
                if (dragStart.current) { dragStart.current = null; setIsDragging(false); }
                if (!draggedDuringPointer.current) handleImagePointerUp();
                draggedDuringPointer.current = false;
              }}
              onPointerCancel={() => { dragStart.current = null; draggedDuringPointer.current = false; setIsDragging(false); }}
              onWheel={e => { e.stopPropagation(); setZoomLevel(c => clampZoom(c + (e.deltaY > 0 ? -0.16 : 0.16))); }}
              onTouchStart={e => {
                if (e.touches.length !== 2) return;
                pinchStartDistance.current = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                pinchStartZoom.current = zoomLevel;
              }}
              onTouchMove={e => {
                if (e.touches.length !== 2 || !pinchStartDistance.current) return;
                setZoomLevel(clampZoom(pinchStartZoom.current * (Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) / pinchStartDistance.current)));
              }}
              onTouchEnd={() => { if (pinchStartDistance.current !== null) { pinchStartDistance.current = null; pinchStartZoom.current = zoomLevel; } }}
            />

            {mediaUrls.length > 1 && (
              <button
                onClick={e => { e.stopPropagation(); shiftLightbox(1); }}
                style={{ position: 'absolute', right: 12, zIndex: 10, width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                aria-label="Next"
              >
                <ChevronRight size={20} />
              </button>
            )}
          </div>

          {/* Bottom bar */}
          <div style={{ flexShrink: 0, padding: '8px 16px 12px' }} onClick={e => e.stopPropagation()}>
            {/* Thumbnails */}
            {mediaUrls.length > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 8 }}>
                {mediaUrls.map((url, idx) => (
                  <button
                    key={idx}
                    onClick={e => { e.stopPropagation(); openLightboxAt(idx); }}
                    style={{
                      width: 44, height: 44, borderRadius: 8, overflow: 'hidden', flexShrink: 0, padding: 0, cursor: 'pointer',
                      border: lightboxIndex === idx ? '2px solid #fff' : '2px solid rgba(255,255,255,0.2)',
                      opacity: lightboxIndex === idx ? 1 : 0.5,
                      transform: lightboxIndex === idx ? 'scale(1.1)' : 'scale(1)',
                      transition: 'all 0.2s',
                    }}
                  >
                    <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  </button>
                ))}
              </div>
            )}
            {/* Dots */}
            {mediaUrls.length > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginBottom: 8 }}>
                {mediaUrls.map((_, idx) => (
                  <div key={idx} style={{ height: 3, borderRadius: 2, background: lightboxIndex === idx ? '#fff' : 'rgba(255,255,255,0.28)', width: lightboxIndex === idx ? 16 : 6, transition: 'all 0.2s' }} />
                ))}
              </div>
            )}
            {/* Zoom row */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <button onClick={e => { e.stopPropagation(); setZoomLevel(c => clampZoom(c - 0.25)); }} style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ZoomOut size={14} />
              </button>
              <span style={{ minWidth: 40, textAlign: 'center', color: '#fff', fontSize: 11, fontWeight: 600, background: 'rgba(255,255,255,0.1)', borderRadius: 99, padding: '3px 8px' }}>
                {(zoomLevel * 100).toFixed(0)}%
              </span>
              <button onClick={e => { e.stopPropagation(); setZoomLevel(c => clampZoom(c + 0.25)); }} style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ZoomIn size={14} />
              </button>
              {zoomLevel > 1 && (
                <button onClick={e => { e.stopPropagation(); resetViewport(); }} style={{ height: 32, borderRadius: 99, background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, padding: '0 10px', fontSize: 11 }}>
                  <RotateCcw size={12} /> Reset
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
      <div
        id={`post-${post.id}`}
        className={cn(
          "feed-card hover-3d-card scroll-mt-24 overflow-hidden border border-border/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.98),rgba(247,250,248,0.92))] p-4 shadow-[0_16px_40px_rgba(20,63,41,0.08)] transition-all dark:border-white/10 dark:bg-[linear-gradient(180deg,rgba(20,26,24,0.98),rgba(13,18,17,0.96))] dark:shadow-[0_18px_48px_rgba(0,0,0,0.38)] sm:p-5",
          post.is_announcement && "border-l-4 border-l-accent",
          highlighted && "ring-2 ring-primary/40 shadow-lg"
        )}
      >
        {post.is_announcement && (
          <div className="mb-4 flex items-center gap-2 rounded-full border border-accent/30 bg-accent/18 px-3 py-1.5 text-xs font-medium text-accent-foreground dark:border-accent/40 dark:bg-accent/15 dark:text-accent">
            <Megaphone size={13} />
            <span>📢 {t('officialAnnouncement')}</span>
            {post.is_pinned && <Pin size={12} className="ml-1" />}
          </div>
        )}

        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="h-11 w-11 ring-1 ring-primary/10">
              <AvatarImage src={post.profiles?.avatar_url ?? ''} />
              <AvatarFallback className="bg-primary/15 text-primary font-bold text-sm">
                {post.profiles?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate font-semibold text-sm text-foreground">{post.profiles?.full_name ?? 'Unknown'}</p>
                {post.profiles?.occupation && (
                  <span className="rounded-full bg-primary/8 px-2 py-0.5 text-[10px] font-medium text-primary/80 dark:bg-primary/15 dark:text-primary">
                    {post.profiles.occupation}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}</span>
                {post.location_tag && (
                  <><span>·</span><MapPin size={11} /><span>{post.location_tag}</span></>
                )}
              </div>
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="rounded-full border border-border/70 bg-background/60 p-2 text-muted-foreground transition-colors hover:border-primary/25 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]">
                <MoreHorizontal size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(isAuthor || isAdmin) && (
                <DropdownMenuItem className="text-destructive" onClick={() => setShowDeleteConfirm(true)}>
                  <Trash2 size={14} className="mr-2" />{t('deletePost')}
                </DropdownMenuItem>
              )}
              {user && user.id !== post.author_id && (
                <DropdownMenuItem
                  onClick={() => {
                    setReportTarget({
                      contentType: 'post',
                      contentId: post.id,
                      contentSnippet: post.content,
                      reportedUserId: post.author_id,
                    });
                    setReportModalOpen(true);
                  }}
                >
                  <Flag size={14} className="mr-2 text-red-500" />{t('reportPost')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Post?</AlertDialogTitle>
              <AlertDialogDescription>
                This will remove this {post.is_announcement ? 'announcement' : 'post'} from the live feed. Admins can permanently delete it later.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deleteMutation.isPending}
                onClick={(event) => {
                  event.preventDefault();
                  deleteMutation.mutate();
                }}
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Content */}
        <div className="mb-4 space-y-2">
          {showTranslation && translatedText ? (
            <div className="bg-primary/5 border border-primary/10 rounded-xl p-3 text-xs leading-relaxed animate-fade-in-up">
              <p className="font-semibold text-primary mb-1 flex items-center gap-1.5">
                <span>
                  🌐 {language === 'te'
                    ? `${isPostTelugu ? 'తెలుగు' : 'English'} ${t('translatedFrom')}:`
                    : `${t('translatedFrom')} ${isPostTelugu ? 'Telugu' : 'English'}:`}
                </span>
              </p>
              <p className="text-foreground/95 dark:text-foreground/90">{translatedText}</p>
              <button 
                onClick={() => setShowTranslation(false)}
                className="mt-2 text-primary font-semibold hover:underline block"
              >
                {t('originalPost')}
              </button>
            </div>
          ) : (
            <p className="text-[15px] leading-7 text-foreground/95 dark:text-foreground/90">{post.content}</p>
          )}

          {post.content && post.content.trim().length > 3 && (
            <button
              onClick={handleTranslate}
              disabled={translating}
              className="text-xs text-primary font-medium hover:underline flex items-center gap-1 mt-1.5"
            >
              {translating ? (
                <><Loader2 size={10} className="animate-spin" /> {t('loading')}</>
              ) : (
                <>🌐 {showTranslation ? t('originalPost') : t('translatePost')}</>
              )}
            </button>
          )}
        </div>

        {/* ── Photo Collage ── */}
        {mediaUrls.length > 0 && (
          <div className="mb-4 overflow-hidden rounded-2xl border border-border/40 dark:border-white/10">
            {/* 1 image — wide cinematic */}
            {mediaUrls.length === 1 && (
              <div
                className="relative cursor-pointer group"
                style={{ aspectRatio: '16/9' }}
                onClick={() => openLightboxAt(0)}
              >
                {isVideo(mediaUrls[0]) ? (
                  <FeedVideoThumbnail url={mediaUrls[0]} className="absolute inset-0 h-full w-full" />
                ) : (
                  <img
                    src={mediaUrls[0]}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              </div>
            )}

            {/* 2 images — side by side, tall */}
            {mediaUrls.length === 2 && (
              <div className="flex gap-0.5" style={{ height: 260 }}>
                {mediaUrls.map((url, i) => (
                  <div
                    key={i}
                    className="relative flex-1 cursor-pointer group overflow-hidden"
                    onClick={() => openLightboxAt(i)}
                  >
                    {isVideo(url) ? (
                      <FeedVideoThumbnail url={url} className="absolute inset-0 h-full w-full" />
                    ) : (
                      <img
                        src={url}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                      />
                    )}
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300" />
                  </div>
                ))}
              </div>
            )}

            {/* 3 images — one tall left + two stacked right */}
            {mediaUrls.length === 3 && (
              <div className="flex gap-0.5" style={{ height: 280 }}>
                <div
                  className="relative cursor-pointer group overflow-hidden"
                  style={{ flex: '0 0 60%' }}
                  onClick={() => openLightboxAt(0)}
                >
                  <img
                    src={mediaUrls[0]}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                </div>
                <div className="flex flex-1 flex-col gap-0.5">
                  {[1, 2].map(i => (
                    <div
                      key={i}
                      className="relative flex-1 cursor-pointer group overflow-hidden"
                      onClick={() => openLightboxAt(i)}
                    >
                      <img
                        src={mediaUrls[i]}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                        onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4 images — 2×2 mosaic with slightly unequal sizes */}
            {mediaUrls.length >= 4 && (
              <div className="flex flex-col gap-0.5" style={{ height: 300 }}>
                {/* Top row — wider first image */}
                <div className="flex flex-1 gap-0.5">
                  <div
                    className="relative cursor-pointer group overflow-hidden"
                    style={{ flex: '0 0 58%' }}
                    onClick={() => openLightboxAt(0)}
                  >
                    <img
                      src={mediaUrls[0]}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                  </div>
                  <div
                    className="relative flex-1 cursor-pointer group overflow-hidden"
                    onClick={() => openLightboxAt(1)}
                  >
                    <img
                      src={mediaUrls[1]}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                  </div>
                </div>
                {/* Bottom row — wider second image */}
                <div className="flex flex-1 gap-0.5">
                  <div
                    className="relative flex-1 cursor-pointer group overflow-hidden"
                    onClick={() => openLightboxAt(2)}
                  >
                    <img
                      src={mediaUrls[2]}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                  </div>
                  <div
                    className="relative cursor-pointer group overflow-hidden"
                    style={{ flex: '0 0 58%' }}
                    onClick={() => openLightboxAt(3)}
                  >
                    <img
                      src={mediaUrls[3]}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                    {mediaUrls.length > 4 && (
                      <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                        <span className="text-white font-bold text-2xl">+{mediaUrls.length - 4}</span>
                      </div>
                    )}
                    {mediaUrls.length <= 4 && (
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Action Bar */}
        {(() => {
          const effectiveCommentsCount = (showComments || queryClient.getQueryData(['comments', post.id])) && comments
            ? comments.length
            : (post.comments_count ?? 0);

          return (
            <div className="grid grid-cols-3 gap-2 border-t border-border/70 pt-4 dark:border-white/10">
              <button
                onClick={() => likeMutation.mutate()}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-sm transition-colors hover-3d-button",
                  post.liked_by_user
                    ? "text-destructive bg-destructive/10"
                    : "bg-muted/45 text-muted-foreground hover:text-destructive hover:bg-destructive/10 dark:bg-white/[0.05] dark:hover:bg-destructive/15"
                )}
              >
                <Heart size={16} className={post.liked_by_user ? "fill-destructive" : ""} />
                <span className="font-medium">{post.likes_count ?? 0}</span>
              </button>

              <button
                onClick={handleToggleComments}
                disabled={commentMutation.isPending}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-muted/45 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:text-primary hover:bg-primary/10 hover-3d-button disabled:opacity-50 disabled:cursor-not-allowed dark:bg-white/[0.05] dark:hover:bg-primary/15"
              >
                <MessageCircle size={16} />
                <span className="font-medium">{effectiveCommentsCount}</span>
              </button>

              <button
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-muted/45 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:text-primary hover:bg-primary/10 hover-3d-button dark:bg-white/[0.05] dark:hover:bg-primary/15"
                onClick={async () => {
                  const shareUrl = buildPublicPostShareUrl(post.id);
                  const text = `${post.profiles?.full_name ?? 'Someone'} posted: ${post.content.slice(0, 120)}${post.content.length > 120 ? '…' : ''}`;
                  if (navigator.share) {
                    try {
                      await navigator.share({ title: 'Village Connect', text, url: shareUrl });
                    } catch {}
                  } else {
                    await navigator.clipboard.writeText(shareUrl);
                    toast.success('Link copied');
                  }
                }}
                title="Share post"
              >
                <Share2 size={16} />
              </button>
            </div>
          );
        })()}

        {/* Comments Section */}
        {showComments && (
          <div ref={commentSectionRef} className="mt-4 space-y-3 rounded-[24px] border border-border/60 bg-muted/22 p-3 sm:p-4 animate-in fade-in slide-in-from-top-2 duration-200">
            {/* Instagram-style Top Sheet Handle & Header */}
            <div className="w-8 h-1 bg-muted-foreground/30 rounded-full mx-auto mb-2" />
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <span className="text-xs font-bold text-foreground">
                Comments ({comments.length})
              </span>
              <button
                type="button"
                onClick={() => setShowComments(false)}
                className="text-muted-foreground hover:text-foreground text-xs p-1 rounded-full hover:bg-muted/80 transition-colors"
                title="Close comments"
              >
                <X size={14} />
              </button>
            </div>

            {comments.length === 0 && (
              <p className="text-center text-xs text-muted-foreground py-2">
                No comments yet. Be the first to comment! 💬
              </p>
            )}

            {commentThreads.map((thread) => {
              const canDeleteThread = (isSuperAdminOrAdmin || user?.id === thread.author_id);
              const authorName = thread.profiles?.full_name || 'Member';
              const parsed = parseCommentContent(thread.content);
              const isPostAuthor = thread.author_id === post.author_id;
              const isLiked = likedCommentIds.has(thread.id);
              const isExpanded = !!expandedThreads[thread.id];
              const replyCount = thread.replies.length;
              const currentReplyLimit = visibleReplyCounts[thread.id] ?? 5;
              const visibleReplies = thread.replies.slice(0, currentReplyLimit);
              const remainingReplies = replyCount - currentReplyLimit;

              return (
                <div key={thread.id} className="py-2.5 first:pt-0 border-b border-border/20 last:border-b-0">
                  {/* Top-level Main Comment (Fully to the left) */}
                  <div className="flex gap-2.5 sm:gap-3 items-start group">
                    <Avatar className="w-8 h-8 flex-shrink-0 mt-0.5 ring-1 ring-border/30">
                      <AvatarImage src={thread.profiles?.avatar_url ?? ''} />
                      <AvatarFallback className="text-xs bg-muted text-muted-foreground font-bold">
                        {authorName.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="leading-snug">
                        <span className="text-xs font-bold text-foreground mr-1.5">{authorName}</span>
                        <span className="text-[11px] text-muted-foreground mr-1.5 font-normal">
                          {formatInstaTime(thread.created_at)}
                        </span>
                        {isPostAuthor && (
                          <span className="text-[10px] text-muted-foreground/75 font-medium mr-1.5">
                            • Author
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-foreground/95 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                        <RichEmojiText text={parsed.body || thread.content} />
                      </p>

                      <div className="flex items-center gap-3.5 mt-1.5 text-[11px] font-semibold text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo({ id: thread.id, authorName, rootCommentId: thread.id });
                            setExpandedThreads(prev => ({ ...prev, [thread.id]: true }));
                            setTimeout(() => {
                              commentInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              commentInputRef.current?.focus();
                            }, 80);
                          }}
                          className="hover:text-foreground transition-colors"
                        >
                          Reply
                        </button>
                        {canDeleteThread && (
                          <button
                            type="button"
                            onClick={() => deleteCommentMutation.mutate(thread.id)}
                            disabled={deleteCommentMutation.isPending}
                            className="hover:text-destructive text-muted-foreground/60 p-0.5 transition-colors"
                            title="Delete comment"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                        {user && user.id !== thread.author_id && (
                          <button
                            type="button"
                            onClick={() => {
                              setReportTarget({
                                contentType: 'comment',
                                contentId: thread.id,
                                contentSnippet: thread.content,
                                reportedUserId: thread.author_id,
                              });
                              setReportModalOpen(true);
                            }}
                            className="hover:text-red-500 text-muted-foreground/60 p-0.5 transition-colors"
                            title="Report comment"
                          >
                            <Flag size={11} />
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCommentLike(thread.id)}
                      className="text-muted-foreground hover:text-destructive p-1 transition-colors shrink-0 mt-0.5 flex flex-col items-center gap-0.5 min-w-[20px]"
                      title="Like comment"
                    >
                      <Heart
                        size={13}
                        className={isLiked ? "fill-destructive text-destructive" : ""}
                      />
                      {(commentLikeCounts[thread.id] ?? 0) > 0 && (
                        <span className="text-[10px] text-muted-foreground font-semibold leading-none">
                          {commentLikeCounts[thread.id]}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Sub-comments / Replies Section (Indented to the right) */}
                  {replyCount > 0 && (
                    <div className="pl-10 sm:pl-11 mt-1.5">
                      {!isExpanded ? (
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedThreads(prev => ({ ...prev, [thread.id]: true }));
                            setVisibleReplyCounts(prev => ({ ...prev, [thread.id]: Math.min(5, replyCount) }));
                          }}
                          className="flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground py-1 transition-colors group/view"
                        >
                          <span className="w-6 h-[1.5px] bg-muted-foreground/40 group-hover/view:bg-foreground/70 transition-colors" />
                          <span>
                            View {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                          </span>
                        </button>
                      ) : (
                        <div className="space-y-2 mt-1">
                          {visibleReplies.map((reply) => {
                            const canDeleteReply = (isSuperAdminOrAdmin || user?.id === reply.author_id);
                            const replyAuthor = reply.profiles?.full_name || 'Member';
                            const replyParsed = parseCommentContent(reply.content);
                            const isReplyPostAuthor = reply.author_id === post.author_id;
                            const isReplyLiked = likedCommentIds.has(reply.id);

                            return (
                              <div key={reply.id} className="flex gap-2 items-start group">
                                <Avatar className="w-6 h-6 flex-shrink-0 mt-0.5 ring-1 ring-border/30">
                                  <AvatarImage src={reply.profiles?.avatar_url ?? ''} />
                                  <AvatarFallback className="text-[10px] bg-muted text-muted-foreground font-bold">
                                    {replyAuthor.charAt(0).toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>

                                <div className="flex-1 min-w-0">
                                  <div className="leading-snug">
                                    <span className="text-xs font-bold text-foreground mr-1.5">{replyAuthor}</span>
                                    <span className="text-[11px] text-muted-foreground mr-1.5 font-normal">
                                      {formatInstaTime(reply.created_at)}
                                    </span>
                                    {isReplyPostAuthor && (
                                      <span className="text-[10px] text-muted-foreground/75 font-medium mr-1.5">
                                        • Author
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-xs text-foreground/95 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                                    <RichEmojiText text={replyParsed.body || reply.content} />
                                  </p>

                                  <div className="flex items-center gap-3.5 mt-1 text-[11px] font-semibold text-muted-foreground">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyTo({ id: reply.id, authorName: replyAuthor, rootCommentId: thread.id });
                                        setTimeout(() => {
                                          commentInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                          commentInputRef.current?.focus();
                                        }, 80);
                                      }}
                                      className="hover:text-foreground transition-colors"
                                    >
                                      Reply
                                    </button>
                                    {canDeleteReply && (
                                      <button
                                        type="button"
                                        onClick={() => deleteCommentMutation.mutate(reply.id)}
                                        disabled={deleteCommentMutation.isPending}
                                        className="hover:text-destructive text-muted-foreground/60 p-0.5 transition-colors"
                                        title="Delete comment"
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    )}
                                    {user && user.id !== reply.author_id && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReportTarget({
                                            contentType: 'comment',
                                            contentId: reply.id,
                                            contentSnippet: reply.content,
                                            reportedUserId: reply.author_id,
                                          });
                                          setReportModalOpen(true);
                                        }}
                                        className="hover:text-red-500 text-muted-foreground/60 p-0.5 transition-colors"
                                        title="Report reply"
                                      >
                                        <Flag size={11} />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => toggleCommentLike(reply.id)}
                                  className="text-muted-foreground hover:text-destructive p-1 transition-colors shrink-0 mt-0.5 flex flex-col items-center gap-0.5 min-w-[20px]"
                                  title="Like comment"
                                >
                                  <Heart
                                    size={12}
                                    className={isReplyLiked ? "fill-destructive text-destructive" : ""}
                                  />
                                  {(commentLikeCounts[reply.id] ?? 0) > 0 && (
                                    <span className="text-[9px] text-muted-foreground font-semibold leading-none">
                                      {commentLikeCounts[reply.id]}
                                    </span>
                                  )}
                                </button>
                              </div>
                            );
                          })}

                          {/* Pagination controls for replies (5-10 at a time) */}
                          <div className="flex items-center gap-3 pt-1">
                            {remainingReplies > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setVisibleReplyCounts(prev => ({
                                    ...prev,
                                    [thread.id]: Math.min(replyCount, currentReplyLimit + 5),
                                  }));
                                }}
                                className="flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground py-0.5 transition-colors group/more"
                              >
                                <span className="w-5 h-[1.5px] bg-muted-foreground/40 group-hover/more:bg-foreground/70 transition-colors" />
                                <span>
                                  View {Math.min(5, remainingReplies)} more {remainingReplies === 1 ? 'reply' : 'replies'}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedThreads(prev => ({ ...prev, [thread.id]: false }))}
                              className="flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground py-0.5 transition-colors group/hide"
                            >
                              <span className="w-5 h-[1.5px] bg-muted-foreground/40 group-hover/hide:bg-foreground/70 transition-colors" />
                              <span>Hide replies</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Instagram-style Quick Emoji Reaction Bar with authentic WhatsApp/Apple 3D emojis */}
            <div className="flex items-center justify-between px-1 py-1.5 border-t border-border/30 overflow-x-auto no-scrollbar gap-1">
              {QUICK_EMOJI_ITEMS.map((item) => (
                <button
                  key={item.char}
                  type="button"
                  onClick={() => {
                    setCommentText(prev => prev + item.char);
                    commentInputRef.current?.focus();
                  }}
                  className="p-1 rounded-full hover:scale-125 active:scale-95 transition-transform flex items-center justify-center shrink-0"
                  title={`Add ${item.title}`}
                >
                  <AppleEmoji char={item.char} code={item.code} size={22} alt={item.title} />
                </button>
              ))}
            </div>

            {/* Instagram-style Reply Indicator */}
            {replyTo && (
              <div className="flex items-center justify-between bg-primary/10 border border-primary/20 rounded-full px-3.5 py-1 text-xs text-primary shadow-sm animate-in fade-in slide-in-from-bottom-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-muted-foreground text-[11px] shrink-0">Replying to</span>
                  <span className="font-semibold text-primary truncate text-[11px]">@{replyTo.authorName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
                  title="Cancel reply"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Instagram-style Input Bar */}
            <div className="pt-1 flex items-center gap-2">
              <Avatar className="w-7 h-7 shrink-0 ring-1 ring-primary/20">
                <AvatarFallback className="text-[11px] bg-primary/15 text-primary font-bold">
                  {user?.email?.charAt(0).toUpperCase() ?? 'U'}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0 flex items-center bg-background border border-border/80 dark:border-white/15 rounded-full px-3.5 py-1.5 shadow-sm focus-within:ring-2 focus-within:ring-primary/40 transition-all">
                <input
                  ref={commentInputRef}
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={replyTo ? `Reply to @${replyTo.authorName}…` : t('commentPlaceholder')}
                  disabled={commentMutation.isPending}
                  className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
                  onKeyDown={(e) => e.key === 'Enter' && !commentMutation.isPending && commentMutation.mutate()}
                />
                <button
                  onClick={() => commentMutation.mutate()}
                  disabled={!commentText.trim() || commentMutation.isPending}
                  className="font-bold text-xs text-primary hover:text-primary/80 disabled:opacity-30 disabled:cursor-not-allowed transition-opacity px-2 py-0.5 shrink-0"
                  aria-label={t('addComment')}
                >
                  {commentMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : 'Post'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {reportModalOpen && reportTarget && (
        <ReportModal
          isOpen={reportModalOpen}
          onClose={() => {
            setReportModalOpen(false);
            setReportTarget(null);
          }}
          contentType={reportTarget.contentType}
          contentId={reportTarget.contentId}
          contentSnippet={reportTarget.contentSnippet}
          reportedUserId={reportTarget.reportedUserId}
          villageId={post.village_id}
        />
      )}
    </>
  );
});
PostCard.displayName = 'PostCard';

const DeletedFeedMediaGrid: React.FC<{
  mediaUrls: string[];
  onOpenLightbox: (index: number) => void;
}> = ({ mediaUrls, onOpenLightbox }) => {
  if (mediaUrls.length === 0) return null;

  return (
    <div className="mb-3 overflow-hidden rounded-2xl border border-border/45 dark:border-white/10">
      {/* 1 image */}
      {mediaUrls.length === 1 && (
        <div
          className="relative cursor-pointer group"
          style={{ aspectRatio: '16/9' }}
          onClick={() => onOpenLightbox(0)}
        >
          <img
            src={mediaUrls[0]}
            alt=""
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
        </div>
      )}

      {/* 2 images */}
      {mediaUrls.length === 2 && (
        <div className="flex gap-0.5" style={{ height: 200 }}>
          {mediaUrls.map((url, i) => (
            <div
              key={i}
              className="relative flex-1 cursor-pointer group overflow-hidden"
              onClick={() => onOpenLightbox(i)}
            >
              <img
                src={url}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300" />
            </div>
          ))}
        </div>
      )}

      {/* 3 images */}
      {mediaUrls.length === 3 && (
        <div className="flex gap-0.5" style={{ height: 220 }}>
          <div
            className="relative cursor-pointer group overflow-hidden"
            style={{ flex: '0 0 60%' }}
            onClick={() => onOpenLightbox(0)}
          >
            <img
              src={mediaUrls[0]}
              alt=""
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
          </div>
          <div className="flex flex-1 flex-col gap-0.5">
            {[1, 2].map(i => (
              <div
                key={i}
                className="relative flex-1 cursor-pointer group overflow-hidden"
                onClick={() => onOpenLightbox(i)}
              >
                <img
                  src={mediaUrls[i]}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                  onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4+ images */}
      {mediaUrls.length >= 4 && (
        <div className="flex flex-col gap-0.5" style={{ height: 240 }}>
          <div className="flex flex-1 gap-0.5">
            <div
              className="relative cursor-pointer group overflow-hidden"
              style={{ flex: '0 0 58%' }}
              onClick={() => onOpenLightbox(0)}
            >
              <img
                src={mediaUrls[0]}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
            </div>
            <div
              className="relative flex-1 cursor-pointer group overflow-hidden"
              onClick={() => onOpenLightbox(1)}
            >
              <img
                src={mediaUrls[1]}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
            </div>
          </div>
          <div className="flex flex-1 gap-0.5">
            <div
              className="relative flex-1 cursor-pointer group overflow-hidden"
              onClick={() => onOpenLightbox(2)}
            >
              <img
                src={mediaUrls[2]}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
            </div>
            <div
              className="relative flex-1 cursor-pointer group overflow-hidden"
              style={{ flex: '0 0 58%' }}
              onClick={() => onOpenLightbox(3)}
            >
              <img
                src={mediaUrls[3]}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
              />
              {mediaUrls.length > 4 && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                  <span className="text-white font-bold text-lg">+{mediaUrls.length - 4}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const DeletedPostCard: React.FC<{
  post: PostWithAuthor;
  onRestore: (postId: string) => void;
  onPermanentDelete: (postId: string) => void;
  isRestoring?: boolean;
  isDeleting?: boolean;
}> = ({ post, onRestore, onPermanentDelete, isRestoring, isDeleting }) => {
  const mediaUrls = post.media_urls ?? [];
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  return (
    <div className="rounded-[24px] border border-destructive/20 bg-card p-4 shadow-sm space-y-3">
      {/* Header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Avatar className="h-10 w-10 border border-destructive/10">
            <AvatarImage src={post.profiles?.avatar_url ?? ""} />
            <AvatarFallback className="bg-destructive/10 text-destructive text-sm font-semibold">
              {post.profiles?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-sm font-bold text-foreground">{post.profiles?.full_name ?? 'Unknown'}</p>
              <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
                Deleted
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Posted {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto justify-start sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onRestore(post.id)}
            disabled={isRestoring || isDeleting}
            className="flex-1 sm:flex-initial rounded-xl text-xs font-bold"
          >
            {isRestoring ? <Loader2 size={12} className="mr-1.5 animate-spin" /> : <RotateCcw size={12} className="mr-1.5" />}
            Restore
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => onPermanentDelete(post.id)}
            disabled={isRestoring || isDeleting}
            className="flex-1 sm:flex-initial rounded-xl text-xs font-bold"
          >
            {isDeleting ? <Loader2 size={12} className="mr-1.5 animate-spin" /> : <Trash2 size={12} className="mr-1.5" />}
            <span>Delete<span className="hidden sm:inline"> Permanently</span></span>
          </Button>
        </div>
      </div>

      {/* Content */}
      {post.content && (
        <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">{post.content}</p>
      )}

      {/* Media Grid */}
      {mediaUrls.length > 0 && (
        <DeletedFeedMediaGrid mediaUrls={mediaUrls} onOpenLightbox={(idx) => setLightboxIndex(idx)} />
      )}

      {/* Simple self-contained Lightbox */}
      {lightboxIndex !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4" onClick={() => setLightboxIndex(null)}>
          <button className="absolute top-4 right-4 text-white hover:text-gray-300" onClick={() => setLightboxIndex(null)}>
            <X size={24} />
          </button>
          <img src={mediaUrls[lightboxIndex]} alt="" className="max-h-full max-w-full object-contain rounded-lg" />
        </div>
      )}
    </div>
  );
};

// ---- Main Feed Page ----
const FeedPage: React.FC = () => {
  const { user, profile, role } = useAuth();
  const { currentVillage, villages, loading: villageLoading } = useVillage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [feedSort, setFeedSort] = useState<FeedSort>('pinned_newest');
  const [showFeedHeaderDetails, setShowFeedHeaderDetails] = useState(false);
  const [superAdminView, setSuperAdminView] = useState<'feed' | 'deleted'>('feed');
  const [permanentDeletePostId, setPermanentDeletePostId] = useState<string | null>(null);
  const isSuperAdmin = role === 'super_admin';
  const showDeletedFeed = isSuperAdmin && superAdminView === 'deleted';
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: notificationSettings } = useVillageNotificationSettings();
  const feedDisplayName = notificationSettings?.feed_display_name || 'Village Updates';

  useEffect(() => {
    const unregister = registerOfflineSync(queryClient, () => currentVillage?.id);
    return () => unregister();
  }, [queryClient, currentVillage?.id]);

  const { data: posts = [], isLoading, isPending: postsPending, isFetching, error } = useQuery({
    queryKey: ['posts', currentVillage?.id],
    enabled: !!currentVillage?.id,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('posts')
        .select('*, profiles!posts_author_id_profiles_fkey(full_name, avatar_url, occupation)')
        .eq('village_id', currentVillage!.id)
        .eq('is_deleted', false)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      if (!data || data.length === 0) return [];

      const postIds = (data as any[]).map((p) => p.id);

      // Fetch user's likes in a single fast query
      const userLikesRes = user && postIds.length > 0
        ? await (supabase as any).from('likes').select('post_id').eq('user_id', user.id).in('post_id', postIds)
        : { data: [] };

      const likedIds = new Set(((userLikesRes.data ?? []) as Array<{ post_id: string }>).map((l) => l.post_id));

      return (data as any[]).map((p) => ({
        ...p,
        likes_count: p.likes_count ?? 0,
        comments_count: p.comments_count ?? 0,
        liked_by_user: likedIds.has(p.id),
      }));
    },
  });

  const isFeedLoading = (isLoading || postsPending || (isFetching && (posts as PostWithAuthor[]).length === 0)) && (posts as PostWithAuthor[]).length === 0;

  const { data: deletedPosts = [], isLoading: deletedPostsLoading } = useQuery({
    queryKey: ['deleted-posts', currentVillage?.id],
    enabled: !!currentVillage?.id && isSuperAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('posts')
        .select(`*, profiles!posts_author_id_profiles_fkey(full_name, avatar_url, occupation)`)
        .eq('village_id', currentVillage!.id)
        .eq('is_deleted', true)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data ?? []).map((post: any) => ({
        ...post,
        likes_count: post.likes_count ?? 0,
        comments_count: post.comments_count ?? 0,
        liked_by_user: false,
      })) as PostWithAuthor[];
    },
  });

  const restorePostMutation = useMutation({
    mutationFn: async (postId: string) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Please sign in again.');

      const { data, error } = await supabase.functions.invoke('post-delete', {
        body: { postId, action: 'restore' },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      if (error) {
        const { error: sbErr } = await (supabase as any)
          .from('posts')
          .update({ is_deleted: false })
          .eq('id', postId);
        if (sbErr) throw sbErr;
      } else if (data?.error) {
        throw new Error(data.error);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts', currentVillage?.id] });
      queryClient.invalidateQueries({ queryKey: ['deleted-posts', currentVillage?.id] });
      toast.success('Post restored to feed');
    },
    onError: (error: Error) => toast.error(error.message || 'Unable to restore post'),
  });

  const permanentDeletePostMutation = useMutation({
    mutationFn: async (postId: string) => {
      setPermanentDeletePostId(postId);
      // 1. Attempt post-delete edge function (cleans up Cloudinary assets)
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          const { data, error } = await supabase.functions.invoke('post-delete', {
            body: { postId },
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
          });
          if (!error && !data?.error) return;
        }
      } catch (invokeErr) {
        console.warn('post-delete edge function fallback:', invokeErr);
      }

      // 2. Direct database delete fallback
      const { error: dbErr } = await (supabase as any).from('posts').delete().eq('id', postId);
      if (dbErr) throw dbErr;
    },
    onSuccess: () => {
      setPermanentDeletePostId(null);
      queryClient.invalidateQueries({ queryKey: ['posts', currentVillage?.id] });
      queryClient.invalidateQueries({ queryKey: ['deleted-posts', currentVillage?.id] });
      toast.success('Deleted successfully');
    },
    onError: (error: Error) => {
      setPermanentDeletePostId(null);
      toast.error(error.message || 'Unable to delete post');
    },
  });

  const visiblePosts = useMemo(() => {
    const base = (posts as PostWithAuthor[]).filter((post) => {
      const matchesFilter = (() => {
        if (feedFilter === 'announcement') return !!post.is_announcement;
        if (feedFilter === 'media') return (post.media_urls?.length ?? 0) > 0;
        if (feedFilter === 'text') return (post.media_urls?.length ?? 0) === 0;
        if (feedFilter === 'pinned') return !!post.is_pinned;
        return true;
      })();

      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        post.content?.toLowerCase().includes(q) ||
        post.profiles?.full_name?.toLowerCase().includes(q) ||
        post.location_tag?.toLowerCase().includes(q);

      return matchesFilter && matchesSearch;
    });

    const sorted = [...base];
    if (feedSort === 'newest') {
      sorted.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    } else if (feedSort === 'oldest') {
      sorted.sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
    } else if (feedSort === 'likes') {
      sorted.sort((a, b) => b.likes_count - a.likes_count || (+new Date(b.created_at) - +new Date(a.created_at)));
    } else if (feedSort === 'comments') {
      sorted.sort((a, b) => b.comments_count - a.comments_count || (+new Date(b.created_at) - +new Date(a.created_at)));
    } else {
      sorted.sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return +new Date(b.created_at) - +new Date(a.created_at);
      });
    }

    return sorted;
  }, [posts, feedFilter, feedSort, searchQuery]);

  const feedInsights = useMemo(() => {
    const allPosts = posts as PostWithAuthor[];
    return {
      totalPosts: allPosts.length,
      announcements: allPosts.filter((post) => post.is_announcement).length,
      mediaPosts: allPosts.filter((post) => (post.media_urls?.length ?? 0) > 0).length,
      activeAuthors: new Set(allPosts.map((post) => post.author_id)).size,
    };
  }, [posts]);

  const latestActivityLabel = visiblePosts[0]
    ? formatDistanceToNow(new Date(visiblePosts[0].created_at), { addSuffix: true })
    : 'No recent activity';

  useEffect(() => {
    const targetPostId = searchParams.get('post');
    if (!targetPostId || !visiblePosts.some((post) => post.id === targetPostId)) return;

    window.requestAnimationFrame(() => {
      document.getElementById(`post-${targetPostId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('post');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, visiblePosts]);

  // Show clean skeleton feed loader while village or initial feed is loading
  if (!currentVillage) {
    if (villageLoading || !villages || villages.length === 0) {
      return (
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
          <div className="space-y-4 animate-pulse">
            <div className="h-28 rounded-3xl bg-gradient-to-r from-emerald-800/15 via-emerald-700/15 to-green-700/15 border border-emerald-500/15" />
            <div className="h-16 rounded-2xl bg-muted/50 border border-border/40" />
            <div className="p-5 rounded-2xl bg-card border border-border/40 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-muted/70" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-32 rounded bg-muted/70" />
                  <div className="h-2.5 w-20 rounded bg-muted/50" />
                </div>
              </div>
              <div className="h-4 w-full rounded bg-muted/60" />
              <div className="h-4 w-3/4 rounded bg-muted/40" />
              <div className="h-44 w-full rounded-xl bg-muted/30" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <div className="text-4xl">🏡</div>
        <p className="text-muted-foreground text-sm">No village configured yet.</p>
      </div>
    );
  }

  const isPending = profile?.status === 'pending';

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
      <div className="mb-5 overflow-hidden rounded-[30px] border border-primary/10 bg-[linear-gradient(135deg,rgba(255,255,255,0.98),rgba(245,249,246,0.95))] shadow-[0_18px_60px_rgba(20,63,41,0.10)]">
        <div className="border-b border-border/70 bg-[radial-gradient(circle_at_top_left,_rgba(34,197,94,0.16),_transparent_40%),linear-gradient(135deg,rgba(19,78,45,0.96),rgba(22,101,52,0.92)_52%,rgba(180,123,26,0.82))] px-4 py-4 text-primary-foreground sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-white/85">
                <Sparkles size={12} />
                {feedDisplayName}
              </div>
              <h2 className="mt-2.5 text-xl font-bold tracking-tight sm:text-2xl">Latest village updates</h2>
              <p className="mt-1 text-sm text-primary-foreground/78 hidden sm:block">
                Posts, announcements, and shared photos.
              </p>
            </div>
            <button
              onClick={() => setShowFeedHeaderDetails((current) => !current)}
              className="mt-1 flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20 sm:hidden"
              aria-expanded={showFeedHeaderDetails}
            >
              {showFeedHeaderDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {showFeedHeaderDetails ? 'Less' : 'Stats'}
            </button>
            <button
              onClick={() => setShowFeedHeaderDetails((current) => !current)}
              className="hidden items-center justify-center gap-2 self-start rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20 sm:inline-flex"
              aria-expanded={showFeedHeaderDetails}
            >
              {showFeedHeaderDetails ? t('hideDetails') : t('viewDetails')}
              {showFeedHeaderDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          </div>

          <div className={cn("mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4", showFeedHeaderDetails ? "grid" : "hidden sm:grid")}>
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
              <div className="flex items-center gap-2 text-white/70">
                <Megaphone size={14} />
                <span className="text-[11px] uppercase tracking-[0.16em]">Alerts</span>
              </div>
              <p className="mt-2 text-xl font-semibold text-white">{feedInsights.announcements}</p>
            </div>
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
              <div className="flex items-center gap-2 text-white/70">
                <Images size={14} />
                <span className="text-[11px] uppercase tracking-[0.16em]">Media</span>
              </div>
              <p className="mt-2 text-xl font-semibold text-white">{feedInsights.mediaPosts}</p>
            </div>
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
              <div className="flex items-center gap-2 text-white/70">
                <Users size={14} />
                <span className="text-[11px] uppercase tracking-[0.16em]">Voices</span>
              </div>
              <p className="mt-2 text-xl font-semibold text-white">{feedInsights.activeAuthors}</p>
            </div>
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
              <div className="flex items-center gap-2 text-white/70">
                <Clock3 size={14} />
                <span className="text-[11px] uppercase tracking-[0.16em]">Latest</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-white">{latestActivityLabel}</p>
            </div>
          </div>
        </div>
      </div>

      {showFeedHeaderDetails && (
        <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="rounded-[28px] border border-border/70 bg-card/96 p-5 shadow-[0_14px_40px_rgba(20,63,41,0.08)]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Village details</p>
            <p className="mt-2 text-lg font-semibold text-foreground">{currentVillage.name}</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {currentVillage.description || 'Share important updates, announcements, and photos with your community.'}
            </p>
          </div>

          <div className="rounded-[28px] border border-primary/10 bg-primary/5 p-5 shadow-[0_14px_40px_rgba(20,63,41,0.08)]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary/80">Current view</p>
            <p className="mt-2 text-2xl font-semibold text-foreground">{visiblePosts.length}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              post{visiblePosts.length === 1 ? '' : 's'} visible with the current filter.
            </p>
          </div>
        </div>
      )}

      {false && (
      <div className="hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(255,255,255,0.22),_transparent_28%),radial-gradient(circle_at_bottom_left,_rgba(255,255,255,0.12),_transparent_32%)]" />
        <div className="relative">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center text-2xl">🏘️</div>
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-white/85">
              <Sparkles size={12} />
              {feedDisplayName}
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-[2rem]">{currentVillage.name}</h2>
            <p className="mt-1 text-sm text-primary-foreground/80">
              {currentVillage.district} · {currentVillage.state} · Pop. ~{currentVillage.population?.toLocaleString()}
            </p>
          </div>
        </div>
        {currentVillage.description && (
          <p className="mt-4 max-w-3xl text-sm leading-6 text-primary-foreground/80">
            {currentVillage.description}
          </p>
        )}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
            <div className="flex items-center gap-2 text-white/70">
              <Megaphone size={14} />
              <span className="text-[11px] uppercase tracking-[0.16em]">Alerts</span>
            </div>
            <p className="mt-2 text-xl font-semibold text-white">{feedInsights.announcements}</p>
          </div>
          <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
            <div className="flex items-center gap-2 text-white/70">
              <Images size={14} />
              <span className="text-[11px] uppercase tracking-[0.16em]">Media</span>
            </div>
            <p className="mt-2 text-xl font-semibold text-white">{feedInsights.mediaPosts}</p>
          </div>
          <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
            <div className="flex items-center gap-2 text-white/70">
              <Users size={14} />
              <span className="text-[11px] uppercase tracking-[0.16em]">Voices</span>
            </div>
            <p className="mt-2 text-xl font-semibold text-white">{feedInsights.activeAuthors}</p>
          </div>
          <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-3">
            <div className="flex items-center gap-2 text-white/70">
              <Clock3 size={14} />
              <span className="text-[11px] uppercase tracking-[0.16em]">Latest</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-white">{latestActivityLabel}</p>
          </div>
        </div>
        </div>
      </div>
      )}

      {/* Pending Approval Banner */}
      {isPending && (
        <div className="vcp-card p-4 mb-4 border-l-4 border-l-warning bg-warning/5">
          <div className="flex items-start gap-3">
            <span className="text-2xl">⏳</span>
            <div>
              <p className="font-semibold text-sm text-foreground">Account Pending Approval</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Your account is awaiting admin approval. You can browse the feed but cannot post yet.
              </p>
            </div>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <div className="mb-4 flex items-center gap-1 rounded-2xl border border-border bg-card p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setSuperAdminView('feed')}
            className={cn(
              'flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
              superAdminView === 'feed' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Live {feedDisplayName}
          </button>
          <button
            type="button"
            onClick={() => setSuperAdminView('deleted')}
            className={cn(
              'flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition-colors',
              superAdminView === 'deleted' ? 'bg-destructive text-destructive-foreground' : 'text-muted-foreground hover:text-destructive'
            )}
          >
            Deleted
            <span className="ml-1 rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">{deletedPosts.length}</span>
          </button>
        </div>
      )}

      {showDeletedFeed ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-[24px] border border-destructive/20 bg-card p-4 shadow-sm">
            <div>
              <p className="text-sm font-bold text-foreground">Deleted Feed Posts</p>
              <p className="text-xs text-muted-foreground">Only admins can restore or permanently delete these posts.</p>
            </div>
            <span className="rounded-full bg-destructive/10 px-3 py-1 text-xs font-bold text-destructive">
              {deletedPosts.length}
            </span>
          </div>

          {deletedPostsLoading ? (
            <div className="vcp-card p-6 text-center text-sm text-muted-foreground">Loading deleted posts...</div>
          ) : deletedPosts.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-destructive/20 bg-card p-8 text-center">
              <p className="text-sm font-semibold text-foreground">No deleted feed posts</p>
              <p className="mt-1 text-xs text-muted-foreground">Deleted posts will appear here before permanent cleanup.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {deletedPosts.map((post) => (
                <DeletedPostCard
                  key={post.id}
                  post={post}
                  onRestore={(postId) => restorePostMutation.mutate(postId)}
                  onPermanentDelete={(postId) => permanentDeletePostMutation.mutate(postId)}
                  isRestoring={restorePostMutation.isPending}
                  isDeleting={permanentDeletePostMutation.isPending && permanentDeletePostId === post.id}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Create Post */}
      {profile?.status === 'active' && <CreatePost />}

      {/* Error state */}
      {error && (
        <div className="vcp-card p-4 mb-4 border-l-4 border-l-destructive bg-destructive/5 text-sm text-destructive">
          Failed to load posts. Please refresh and make sure you're logged in.
        </div>
      )}

      {!isFeedLoading && !error && (
        <div className="mb-5 rounded-[28px] border border-border/70 bg-card/95 p-4 shadow-[0_14px_40px_rgba(20,63,41,0.08)] xl:hidden">
          <div className="mb-3 flex items-center gap-2">
            <SlidersHorizontal size={14} className="text-primary" />
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t('feedOrganizer')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2 relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('searchFeed')}
                className="w-full rounded-2xl border border-border bg-muted/40 py-3 pl-9 pr-8 text-sm outline-none focus:ring-2 focus:ring-primary/20"
              />
              {searchQuery && (
                <button
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <select
              value={feedFilter}
              onChange={(e) => setFeedFilter(e.target.value as FeedFilter)}
              className="rounded-2xl border border-border bg-muted/40 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">{t('allPosts')}</option>
              <option value="announcement">{t('announcements')}</option>
              <option value="media">{t('mediaPosts')}</option>
              <option value="text">{t('textPosts')}</option>
              <option value="pinned">{t('pinnedOnly')}</option>
            </select>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Order</p>
            <select
              value={feedSort}
              onChange={(e) => setFeedSort(e.target.value as FeedSort)}
              className="rounded-full border border-border bg-muted/40 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="pinned_newest">Pinned + {t('newestFirst')}</option>
              <option value="newest">{t('newestFirst')}</option>
              <option value="oldest">{t('oldestFirst')}</option>
              <option value="likes">{t('mostLiked')}</option>
              <option value="comments">{t('mostCommented')}</option>
            </select>
            <span className="ml-auto rounded-full bg-primary/8 px-3 py-1 text-[11px] font-medium text-primary">{visiblePosts.length} visible</span>
          </div>
        </div>
      )}

      {/* Posts Feed */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="vcp-card p-4">
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-full bg-muted animate-pulse" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-muted rounded animate-pulse w-32" />
                  <div className="h-2 bg-muted rounded animate-pulse w-24" />
                  <div className="h-12 bg-muted rounded animate-pulse mt-2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (posts as PostWithAuthor[]).length === 0 ? (
        <div className="vcp-card p-12 text-center">
          <div className="text-4xl mb-4">🌾</div>
          <h3 className="font-semibold text-foreground mb-2">{t('noPostsYet')}</h3>
          <p className="text-muted-foreground text-sm">
            {t('beFirstShare')}
          </p>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="vcp-card p-10 text-center">
          <div className="text-3xl mb-3">🔎</div>
          <h3 className="font-semibold text-foreground mb-1">No matching posts</h3>
          <p className="text-muted-foreground text-sm">Try another search word or filter.</p>
        </div>
      ) : (
        <div className="space-y-4 animate-fade-in">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id}
              post={post as PostWithAuthor}
              villageId={currentVillage?.id}
              highlighted={searchParams.get('post') === post.id}
            />
          ))}
        </div>
      )}
      </>
      )}
        </div>

        <aside className="hidden xl:block">
          <div className="sticky top-4 space-y-4">
            <div className="rounded-[28px] border border-border/70 bg-card/96 p-5 shadow-[0_14px_40px_rgba(20,63,41,0.08)]">
              <div className="mb-4 flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-primary" />
                <div>
                  <p className="text-sm font-semibold text-foreground">{t('feedOrganizer')}</p>
                  <p className="text-xs text-muted-foreground">Refine what you want to see</p>
                </div>
              </div>
              <div className="space-y-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('searchFeed')}
                    className="w-full rounded-2xl border border-border bg-muted/40 py-3 pl-9 pr-9 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                  />
                  {searchQuery && (
                    <button
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <select
                  value={feedFilter}
                  onChange={(e) => setFeedFilter(e.target.value as FeedFilter)}
                  className="w-full rounded-2xl border border-border bg-muted/40 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">{t('allPosts')}</option>
                  <option value="announcement">{t('announcements')}</option>
                  <option value="media">{t('mediaPosts')}</option>
                  <option value="text">{t('textPosts')}</option>
                  <option value="pinned">{t('pinnedOnly')}</option>
                </select>
                <select
                  value={feedSort}
                  onChange={(e) => setFeedSort(e.target.value as FeedSort)}
                  className="w-full rounded-2xl border border-border bg-muted/40 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="pinned_newest">Pinned + {t('newestFirst')}</option>
                  <option value="newest">{t('newestFirst')}</option>
                  <option value="oldest">{t('oldestFirst')}</option>
                  <option value="likes">{t('mostLiked')}</option>
                  <option value="comments">{t('mostCommented')}</option>
                </select>
              </div>
            </div>

            <div className="rounded-[28px] border border-border/70 bg-card/96 p-5 shadow-[0_14px_40px_rgba(20,63,41,0.08)]">
              <div className="mb-4 flex items-center gap-2">
                <Sparkles size={16} className="text-primary" />
                <div>
                  <p className="text-sm font-semibold text-foreground">{feedDisplayName} Snapshot</p>
                  <p className="text-xs text-muted-foreground">Live view of your community feed</p>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-2xl bg-muted/35 px-4 py-3">
                  <span className="text-sm text-muted-foreground">Total posts</span>
                  <span className="text-lg font-semibold text-foreground">{feedInsights.totalPosts}</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-muted/35 px-4 py-3">
                  <span className="text-sm text-muted-foreground">Announcements</span>
                  <span className="text-lg font-semibold text-foreground">{feedInsights.announcements}</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-muted/35 px-4 py-3">
                  <span className="text-sm text-muted-foreground">Media stories</span>
                  <span className="text-lg font-semibold text-foreground">{feedInsights.mediaPosts}</span>
                </div>
                <div className="rounded-2xl border border-primary/10 bg-primary/5 px-4 py-4">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-primary/80">Most recent activity</p>
                  <p className="mt-2 text-sm font-semibold text-foreground">{latestActivityLabel}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {visiblePosts.length} post{visiblePosts.length === 1 ? '' : 's'} currently match your view.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default FeedPage;

