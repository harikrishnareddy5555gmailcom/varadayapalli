import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera, Clock, Eye, FileAudio, Globe, ImagePlus, Loader2, Plus, RefreshCw, Send,
  SlidersHorizontal, Smile, Trash2, Users, X, Mic, Volume2, VolumeX, Pause, Pin, Award, AlertCircle,
  RotateCcw, Zap, MoreVertical, Folder, Image, Music, HardDrive
} from 'lucide-react';
import { formatDistanceToNow, formatDistance } from 'date-fns';
import { useTranslation } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { supabase } from '@/services/supabaseService';
import { uploadFile } from '@/services/storageService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { optimizeCloudinaryUrl, getCloudinaryThumbnailUrl } from '@/lib/utils';
import varadayapalliLogo from '@/assets/varadayapalli-logo.png';
import { broadcastVillageNotification, buildNotificationPath } from '@/lib/notifications';
import { requestStoragePermission } from '@/lib/mobilePermissions';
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
import { useUploads } from '@/contexts/UploadContext';
import { retryQueueItem, triggerClientSideCleanup } from '@/services/uploadQueueService';
import {
  getVideoMetadata,
  extractFilmstripThumbnails,
  estimateProcessingTime,
  getMaxClipSeconds,
} from '@/services/videoProcessor';
// Cloudinary media cleanup for village statuses is handled server-side
// by the pg_net database trigger (on_row_deleted_or_updated_cloudinary_cleanup)
// that fires when the DB row is deleted. No client-side Cloudinary credentials needed.

// Scaffolds imported for Phase 1 modular architecture verification
import { StatusRing } from '@/features/status/components/StatusRing';
import { StatusAvatar } from '@/features/status/components/StatusAvatar';
import { StatusPreloader } from '@/features/status/services/StatusPreloader';
import { StatusProgressBar } from '@/features/status/components/StatusProgressBar';
import { StatusPlayer } from '@/features/status/components/StatusPlayer';
import { StatusViewer } from '@/features/status/components/StatusViewer';
import { StatusHeader } from '@/features/status/components/StatusHeader';
import { StatusFooter } from '@/features/status/components/StatusFooter';
import { StatusComposer } from '@/features/status/components/StatusComposer';
import { StatusMediaPicker } from '@/features/status/components/StatusMediaPicker';
import { StatusEditor } from '@/features/status/components/StatusEditor';
import { StatusReactionBar } from '@/features/status/components/StatusReactionBar';
import { StatusViewTracker } from '@/features/status/components/StatusViewTracker';
import { StatusSettings } from '@/features/status/components/StatusSettings';
import { StatusUploadManager } from '@/features/status/services/StatusUploadManager';


type StatusMediaType = 'image' | 'video' | 'audio' | null;

interface StatusProfile {
  full_name: string | null;
  avatar_url: string | null;
}

interface StatusView {
  user_id: string;
  viewed_at: string;
  watched_duration?: number;
  completed?: boolean;
  rewatch_count?: number;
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
  // Pinned/Announcement fields
  is_announcement: boolean;
  is_emergency: boolean;
  priority_level: number;
  is_pinned: boolean;
  pin_priority: number;
  pin_until: string | null;
  highlight_color: string | null;
  admin_verified: boolean;
  profiles?: StatusProfile | null;
  author_role?: string;
  thumbnail_url?: string | null;
}

interface AuthorStatuses {
  authorId: string;
  authorName: string;
  avatarUrl: string | null;
  authorIsSecret: boolean;
  statuses: VillageStatus[];
  hasUnviewed: boolean;
}

interface StatusMediaItem {
  id: string;
  file: File;
  preview: string;
  type: 'image' | 'video' | 'audio';
  content: string;
  trimStart: number;
  trimEnd: number;
  duration: number;
  filmstrip: (string | null)[];
  audioFile?: File | null;
  audioPreview?: string | null;
}

const STATUS_BACKGROUNDS = [
  'linear-gradient(135deg, #128c7e, #075e54)',
  'linear-gradient(135deg, #7c3aed, #4f46e5)',
  'linear-gradient(135deg, #db2777, #ea580c)',
  'linear-gradient(135deg, #ea580c, #eab308)',
  'linear-gradient(135deg, #0984e3, #00cec9)',
  'linear-gradient(135deg, #6c5ce7, #a29bfe)',
  'linear-gradient(135deg, #2d3436, #1e272e)'
];

const STATUS_FONTS = [
  { name: 'Classic (Serif)', value: 'font-serif' },
  { name: 'Modern (Outfit)', value: 'font-outfit' },
  { name: 'Handwritten (Caveat)', value: 'font-caveat' },
  { name: 'Elegant (Playfair)', value: 'font-playfair' },
  { name: 'Code (Monospace)', value: 'font-mono' }
];

const STATUS_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥'];
const STATUS_EMOJIS = [':)', '<3', '🙏', '👏', '🔥', '🌾', '🎉', '✅'];
const DEFAULT_DURATION_HOURS = 24;
const STATUS_AUTO_CLOSE_MS = 15000;

const STATUS_FONTS_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Outfit:wght@800&family=Playfair+Display:ital,wght@1,800&display=swap');
  .font-outfit { font-family: 'Outfit', sans-serif; font-weight: 800; }
  .font-caveat { font-family: 'Caveat', cursive; font-weight: 700; }
  .font-playfair { font-family: 'Playfair Display', serif; font-style: italic; font-weight: 800; }
  .font-serif { font-family: 'Georgia', serif; }
  .font-mono { font-family: 'Courier New', monospace; }
  @keyframes burstUp {
    0% {
      transform: translate3d(0, 0, 0) scale(0.2) rotate(0deg);
      opacity: 0;
    }
    15% {
      opacity: 0.95;
      transform: translate3d(calc(var(--drift-x) * 0.15), calc(var(--drift-y) * 0.15), 0) scale(var(--scale)) rotate(calc(var(--rotate) * 0.15));
    }
    50% {
      transform: translate3d(calc(var(--drift-x) * 0.5 + 24px), calc(var(--drift-y) * 0.5), 0) scale(calc(var(--scale) * 1.08)) rotate(calc(var(--rotate) * 0.5 + 8deg));
    }
    75% {
      transform: translate3d(calc(var(--drift-x) * 0.75 - 16px), calc(var(--drift-y) * 0.75), 0) scale(calc(var(--scale) * 0.96)) rotate(calc(var(--rotate) * 0.75 - 6deg));
    }
    100% {
      opacity: 0;
      transform: translate3d(var(--drift-x), var(--drift-y), 0) scale(0.3) rotate(var(--rotate));
    }
  }
`;

const DB_NAME = 'village_status_db';
const DB_VERSION = 1;
const STORE_NAME = 'statuses';

function openCacheDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getCachedStatuses(villageId: string): Promise<VillageStatus[]> {
  try {
    const db = await openCacheDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result as VillageStatus[];
        const filtered = all.filter(
          (s) => s.village_id === villageId && (s.is_pinned || new Date(s.expires_at).getTime() > Date.now())
        );
        resolve(filtered);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('Failed to load from IndexedDB cache', e);
    return [];
  }
}

async function saveCachedStatuses(villageId: string, statuses: VillageStatus[]): Promise<void> {
  try {
    const db = await openCacheDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const reqAll = store.getAll();
    reqAll.onsuccess = () => {
      const all = reqAll.result as VillageStatus[];
      all.forEach((s) => {
        if (s.village_id === villageId) {
          store.delete(s.id);
        }
      });
      statuses.forEach((s) => store.put(s));
    };
  } catch (e) {
    console.warn('Failed to save to IndexedDB cache', e);
  }
}

function statusAuthorName(status: VillageStatus, currentUserId?: string | null) {
  if (status.author_role === 'super_admin') return 'Varadayapalli Village';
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

function isAudioFile(file: File) {
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba)$/i.test(file.name || '');
}

function isVideoFile(file: File) {
  if (file.type && file.type.startsWith('audio/')) return false;
  if (/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba)$/i.test(file.name || '')) return false;
  if (file.type && file.type.startsWith('video/')) return true;
  return /\.(mp4|m4v|webm|mkv|mov|avi|3gp|ts)$/i.test(file.name || '');
}

function isImageFile(file: File) {
  if (file.type && (file.type.startsWith('audio/') || file.type.startsWith('video/'))) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|gif|webp|bmp|svg|heic|heif|avif)$/i.test(file.name || '');
}

function getMediaType(file: File): StatusMediaType {
  if (isAudioFile(file)) return 'audio';
  if (isVideoFile(file)) return 'video';
  return 'image';
}

function fmtSize(b: number) {
  return b < 1048576 ? (b / 1024).toFixed(0) + " KB" : (b / 1048576).toFixed(1) + " MB";
}

function getStatusBg(bg: string) {
  if (!bg) return '#128c7e';
  return bg.includes('|') ? bg.split('|')[1] : bg;
}

function getStatusFont(bg: string) {
  if (!bg || !bg.includes('|')) return 'font-sans';
  return bg.split('|')[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// STATUS UPLOAD PILL — WhatsApp-style compact upload indicator
// Shows speed/ETA, retry for failed, auto-dismisses when all done.
// ─────────────────────────────────────────────────────────────────────────────
function StatusUploadPill({
  jobs, activeCount, completedCount, failedCount, uploadingCount,
  avgProgress, allDone, onPause, onResume, onCancel, onRetry, onDismiss,
}: {
  jobs: import('@/services/uploadQueueService').QueueItem[];
  activeCount: number;
  completedCount: number;
  failedCount: number;
  uploadingCount: number;
  avgProgress: number;
  allDone: boolean;
  onPause: (id: string) => Promise<void>;
  onResume: (id: string) => Promise<void>;
  onCancel: (id: string) => Promise<void>;
  onRetry: (id: string) => Promise<void>;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);

  // Auto-dismiss pill after 8 s when all done and no failures
  React.useEffect(() => {
    if (allDone && failedCount === 0) {
      const t = setTimeout(onDismiss, 8000);
      return () => clearTimeout(t);
    }
  }, [allDone, failedCount, onDismiss]);

  const getBarPercent = (job: import('@/services/uploadQueueService').QueueItem) => {
    if (['processing', 'publishing'].includes(job.status)) return 95;
    if (job.status === 'completed') return 100;
    if (job.status === 'queued' || job.status === 'preparing') return 0;

    // A video that either still needs compression OR already went through it
    // should keep the 2-phase mapping: compress = 0–40%, upload = 40–99%.
    // Without this, once compressionCompleted flips true the bar jumps back.
    const hadCompressStep = job.mediaType === 'video';

    if (hadCompressStep) {
      if (job.status === 'compressing') return Math.max(1, Math.min(40, Math.round((job.compressProgress || 1) * 0.4)));
      if (job.status === 'uploading') return Math.min(99, 40 + Math.round(job.progress * 0.6));
    }
    if (job.status === 'compressing') return job.compressProgress;
    if (job.status === 'uploading') return job.progress;
    return 0;
  };

  const getStatusLabel = (job: import('@/services/uploadQueueService').QueueItem) => {
    const si = (job as any).speedInfo;
    const barPct = getBarPercent(job);
    switch (job.status) {
      case 'queued': return (job as any).retryCount > 0 ? `Retrying (${(job as any).retryCount}/3)…` : 'Waiting…';
      case 'preparing': return 'Preparing…';
      case 'compressing':
      case 'uploading': {
        if (si?.speedMBs > 0) {
          const eta = si.etaSec != null ? ` · ${si.etaSec < 60 ? si.etaSec + 's' : Math.ceil(si.etaSec / 60) + 'm'}` : '';
          return `Uploading ${barPct}% · ${si.speedMBs} MB/s${eta}`;
        }
        return `Uploading ${barPct}%`;
      }
      case 'processing': return 'Processing…';
      case 'publishing': return 'Publishing…';
      case 'completed': return 'Done ✓';
      case 'failed': return 'Failed ✗';
      case 'paused': return 'Paused ⏸';
      default: return job.status;
    }
  };

  return (
    <div className="border-b border-gray-100 dark:border-gray-800">
      {/* ── Collapsed pill ─────────────────────────────────────── */}
      <div
        className="flex items-center gap-3 px-4 py-2.5 cursor-pointer select-none relative bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm"
        onClick={() => setExpanded(v => !v)}
      >
        {/* Spinner or check */}
        {allDone ? (
          <div className="w-5 h-5 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
            <span className="text-green-600 text-[11px] font-bold">✓</span>
          </div>
        ) : (
          <div className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin flex-shrink-0" />
        )}

        {/* Label */}
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-bold text-gray-800 dark:text-gray-100 leading-tight">
            {allDone
              ? `${completedCount} status${completedCount !== 1 ? 'es' : ''} posted${failedCount > 0 ? ` · ${failedCount} failed` : ' ✓'}`
              : `Posting ${uploadingCount} status${uploadingCount !== 1 ? 'es' : ''}…`}
          </p>
          <p className="text-[10px] text-gray-400 leading-none mt-0.5">
            {allDone ? 'Tap to view · auto-dismisses' : `${avgProgress}% · tap to ${expanded ? 'close' : 'view'}`}
          </p>
        </div>

        {/* Dismiss button (when all done) */}
        {allDone && (
          <button
            onClick={(e) => { e.stopPropagation(); onDismiss(); }}
            className="w-6 h-6 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-all flex-shrink-0"
            title="Dismiss"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        )}

        {/* Chevron (only when not all done or there are failures) */}
        {(!allDone || failedCount > 0) && (
          <svg
            width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
            className={`text-gray-400 flex-shrink-0 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        )}

        {/* Thin progress bar at bottom */}
        {!allDone && (
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gray-100 dark:bg-gray-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500 rounded-r-full"
              style={{ width: `${avgProgress}%` }}
            />
          </div>
        )}
      </div>

      {/* ── Expanded job list ───────────────────────────────────── */}
      {expanded && (
        <div className="bg-gray-50 dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800 max-h-64 overflow-y-auto">
          {jobs.map((job) => {
            const barPct = getBarPercent(job);
            const isBusy = ['queued', 'preparing', 'compressing', 'uploading', 'processing', 'publishing'].includes(job.status);
            const label = job.content
              ? job.content.slice(0, 28) + (job.content.length > 28 ? '…' : '')
              : job.mediaType ? `${job.mediaType.charAt(0).toUpperCase() + job.mediaType.slice(1)} status`
                : 'Text status';
            const si = (job as any).speedInfo;

            return (
              <div key={job.id} className="flex items-center gap-3 px-4 py-2.5">
                {/* Media type icon */}
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${job.status === 'completed' ? 'bg-green-100' :
                    job.status === 'failed' ? 'bg-red-100' :
                      job.status === 'paused' ? 'bg-amber-100' : 'bg-emerald-100'
                  }`}>
                  <span className="text-[14px]">
                    {job.mediaType === 'video' ? '🎬' :
                      job.mediaType === 'image' ? '🖼️' :
                        job.mediaType === 'audio' ? '🎵' : '📝'}
                  </span>
                </div>

                {/* Job info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[12px] font-semibold text-gray-700 dark:text-gray-200 truncate max-w-[140px]">
                      {label}
                    </span>
                    <span className={`text-[9px] font-bold ml-2 flex-shrink-0 ${job.status === 'completed' ? 'text-green-600' :
                        job.status === 'failed' ? 'text-red-500' :
                          job.status === 'paused' ? 'text-amber-500' : 'text-emerald-600'
                      }`}>
                      {getStatusLabel(job)}
                    </span>
                  </div>

                  {/* Progress bar */}
                  {isBusy && (
                    <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${job.status === 'compressing' ? 'bg-blue-400' : 'bg-gradient-to-r from-emerald-400 to-teal-500'
                          }`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}

                  {/* Speed info row */}
                  {job.status === 'uploading' && si && si.speedMBs > 0 && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <Zap size={8} className="text-emerald-500" />
                      <span className="text-[9px] text-emerald-600 font-semibold">
                        {si.speedMBs} MB/s
                        {si.etaSec != null && (
                          <> · {si.etaSec < 60 ? `${si.etaSec}s` : `${Math.ceil(si.etaSec / 60)}m`} left</>
                        )}
                      </span>
                    </div>
                  )}

                  {/* Error message */}
                  {job.status === 'failed' && job.error && (
                    <p className="text-[9px] text-red-400 mt-0.5 truncate">{job.error}</p>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  {job.status === 'failed' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onRetry(job.id); }}
                      className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-blue-500 hover:bg-blue-100 active:scale-90 transition-all"
                      title="Retry upload"
                    >
                      <RotateCcw size={11} />
                    </button>
                  )}
                  {job.status === 'paused' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onResume(job.id); }}
                      className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600 hover:bg-emerald-200 active:scale-90 transition-all"
                      title="Resume"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                    </button>
                  )}
                  {isBusy && job.status !== 'paused' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onPause(job.id); }}
                      className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center text-amber-600 hover:bg-amber-200 active:scale-90 transition-all"
                      title="Pause"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
                    </button>
                  )}
                  {job.status !== 'completed' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onCancel(job.id); }}
                      className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center text-red-400 hover:bg-red-100 active:scale-90 transition-all"
                      title="Cancel"
                    >
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


export default function VillageStatusBar() {
  const { user, profile, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const storageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [mediaSourceSheetOpen, setMediaSourceSheetOpen] = useState(false);
  useOverlayBackNavigation(mediaSourceSheetOpen, () => setMediaSourceSheetOpen(false));

  const [socketConnected, setSocketConnected] = useState(true);
  const [isOnline, setIsOnline] = useState(() => typeof navigator !== 'undefined' ? navigator.onLine : true);
  // Controls whether the upload pill is shown (can be dismissed manually)
  const [pillDismissed, setPillDismissed] = useState(false);

  // Background queue integration
  const { uploadJobs, addToQueue, pauseJob, resumeJob, cancelJob } = useUploads();

  // Reset dismiss state whenever new jobs are added
  useEffect(() => {
    if (uploadJobs.length > 0) setPillDismissed(false);
  }, [uploadJobs.length]);

  // Dummy usage to satisfy TypeScript compiler unused variables warnings in Phase 1
  useEffect(() => {
    void [
      StatusRing, StatusAvatar, StatusProgressBar, StatusPlayer, StatusViewer,
      StatusHeader, StatusFooter, StatusComposer, StatusMediaPicker, StatusEditor,
      StatusReactionBar, StatusViewTracker, StatusSettings, StatusUploadManager
    ];
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateOnlineStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    const handleRealtimeState = (e: Event) => {
      const customEvent = e as CustomEvent;
      const status = customEvent.detail?.status;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setSocketConnected((prev) => prev ? false : prev);
      } else if (status === 'SUBSCRIBED') {
        setSocketConnected((prev) => !prev ? true : prev);
      }
    };

    window.addEventListener('supabase-realtime-state', handleRealtimeState);
    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
      window.removeEventListener('supabase-realtime-state', handleRealtimeState);
    };
  }, []);

  const isConnected = isOnline && socketConnected;
  const viewerVideoRef = useRef<HTMLVideoElement>(null);
  const viewerAudioRef = useRef<HTMLAudioElement>(null);
  const imageGestureRef = useRef<{
    lastDistance: number | null;
    lastCenter: { x: number; y: number } | null;
    lastPointer: { x: number; y: number } | null;
  }>({ lastDistance: null, lastCenter: null, lastPointer: null });

  const [featureAvailable, setFeatureAvailable] = useState(() => hasVillageStatusFeature());

  // Group-based stories state
  const [activeStory, setActiveStory] = useState<{ authorId: string; statusId: string } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [statusSettingsOpen, setStatusSettingsOpen] = useState(false);
  const [statusManagerOpen, setStatusManagerOpen] = useState(false);
  const [managerGroup, setManagerGroup] = useState<AuthorStatuses | null>(null);
  const [deleteConfirmStatusId, setDeleteConfirmStatusId] = useState<string | null>(null);
  const [deletingStatusIds, setDeletingStatusIds] = useState<Set<string>>(new Set());
  const [content, setContent] = useState('');
  const [durationHours, setDurationHours] = useState(DEFAULT_DURATION_HOURS);
  const [background, setBackground] = useState(STATUS_BACKGROUNDS[0]);
  const [selectedFont, setSelectedFont] = useState('font-sans');

  // Media files & previews
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [statusMediaItems, setStatusMediaItems] = useState<StatusMediaItem[]>([]);
  const [selectedItemIndex, setSelectedItemIndex] = useState<number>(-1);
  const musicFileRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [excludedUserIds, setExcludedUserIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [viewerProgress, setViewerProgress] = useState(0);
  const [viewerPaused, setViewerPaused] = useState(false);
  const [viewerMediaLoaded, setViewerMediaLoaded] = useState(false);
  const [imageZoom, setImageZoom] = useState(1);
  const [imagePan, setImagePan] = useState({ x: 0, y: 0 });
  const [replyExpanded, setReplyExpanded] = useState(false);
  const imageContainerRef = useRef<HTMLDivElement | null>(null);

  // Direct Audio Recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingDurationRef = useRef<number>(0);

  // Text-to-Speech Accessibility Reader
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [offlineLoaded, setOfflineLoaded] = useState(false);
  const [floatingEmojis, setFloatingEmojis] = useState<{
    id: string;
    emoji: string;
    left: number;
    bottom: number;
    driftX: number;
    driftY: number;
    rotate: number;
    scale: number;
    duration: number;
    delay: number;
  }[]>([]);

  // Quality state
  const [compressEnabled, setCompressEnabled] = useState(true);

  // Buffering loading state
  const [videoLoading, setVideoLoading] = useState(false);

  // Video trimmer state
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [filmstrip, setFilmstrip] = useState<(string | null)[]>([]);
  const [filmstripLoading, setFilmstripLoading] = useState(false);
  const [sizeEstimation, setSizeEstimation] = useState<{ estimatedSize: number; processingTimeSec: number } | null>(null);
  const trimBarRef = useRef<HTMLDivElement>(null);
  const trimmerVideoRef = useRef<HTMLVideoElement>(null);
  // Refs so event handlers always read the latest values (no stale closure)
  const trimStartRef = useRef(0);
  const trimEndRef = useRef(0);
  const videoDurationRef = useRef(0);
  const selectedItemIndexRef = useRef(-1);
  // Keep refs in sync with state
  trimStartRef.current = trimStart;
  trimEndRef.current = trimEnd;
  videoDurationRef.current = videoDuration;
  selectedItemIndexRef.current = selectedItemIndex;

  // Announcement & Pin controls (Admin and Super Admin options)
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [priorityLevel, setPriorityLevel] = useState(0); // 0=normal, 1=high, 2=critical
  const [isPinned, setIsPinned] = useState(false);
  const [pinPriority, setPinPriority] = useState(0);
  const [pinUntil, setPinUntil] = useState<string | null>(null);
  const [customHighlightColor, setCustomHighlightColor] = useState<string | null>(null);
  const [privacyType, setPrivacyType] = useState<"everyone" | "admin_only" | "custom_exclude">("everyone");
  const [fontListOpen, setFontListOpen] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  // Autocomplete Mentions tags
  const [showMentionSuggestions, setShowMentionSuggestions] = useState(false);
  const [mentionSearchText, setMentionSearchText] = useState("");
  const [textareaCursorPosition, setTextareaCursorPosition] = useState(0);

  // Replies
  const [replyText, setReplyText] = useState("");
  const hasViewed90 = useRef<Set<string>>(new Set());

  const canPostStatus = !!user?.id;
  const isAdminUser = role === 'admin' || role === 'super_admin';
  const isProtectedAdmin = role === 'admin' && Boolean((profile as any)?.role_change_locked);

  const closeViewer = () => {
    stopSpeaking();
    setReplyExpanded(false);
    setImageZoom(1);
    setImagePan({ x: 0, y: 0 });
    setViewerPaused(false);
    setActiveStory(null);
  };

  useOverlayBackNavigation(!!activeStory, closeViewer, 'village-status-viewer');

  useEffect(() => {
    const offUnavailable = subscribeVillageStatusFeatureUnavailable(() => setFeatureAvailable(false));
    const offAvailable = subscribeVillageStatusFeatureAvailable(() => setFeatureAvailable(true));
    return () => {
      offUnavailable();
      offAvailable();
    };
  }, []);

  // Instant query refresh when a status finishes uploading
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.villageId === currentVillage?.id) {
        queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
      }
    };
    window.addEventListener('village-status-uploaded', handler);
    return () => window.removeEventListener('village-status-uploaded', handler);
  }, [currentVillage?.id, queryClient]);

  // Instant cache load: populate React Query cache immediately on mount from IndexedDB
  useEffect(() => {
    if (!currentVillage?.id) return;
    let active = true;
    getCachedStatuses(currentVillage.id).then((cached) => {
      if (!active || !cached || cached.length === 0) return;
      const current = queryClient.getQueryData<VillageStatus[]>(['village-statuses', currentVillage.id]);
      if (!current || current.length === 0) {
        queryClient.setQueryData(['village-statuses', currentVillage.id], cached);
      }
    });
    return () => { active = false; };
  }, [currentVillage?.id, queryClient]);


  const { data: statuses = [], isLoading } = useQuery<VillageStatus[]>({
    queryKey: ['village-statuses', currentVillage?.id],
    enabled: featureAvailable && !!currentVillage?.id && !!user,
    retry: 1,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    refetchInterval: false,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      if (!currentVillage?.id) return [];
      try {
        const { data, error } = await (supabase as any)
          .from('village_statuses')
          .select(`
            id, village_id, author_id, content, media_url, media_type, background, author_is_secret, expires_at, is_hidden, created_at,
            is_announcement, is_emergency, priority_level, is_pinned, pin_priority, pin_until, highlight_color, admin_verified,
            profiles:profiles!village_statuses_author_id_fkey(full_name, avatar_url)
          `)
          .eq('village_id', currentVillage.id)
          .or(`is_pinned.eq.true,expires_at.gt.${new Date().toISOString()}`)
          .order('created_at', { ascending: false });
        if (error) {
          if (isVillageStatusSchemaMissing(error)) {
            disableVillageStatusFeature();
            return [];
          }
          throw error;
        }

        let statusesList = (data ?? []) as VillageStatus[];

        if (statusesList.length > 0) {
          const authorIds = Array.from(new Set(statusesList.map(s => s.author_id)));
          const { data: rolesData } = await supabase
            .from('user_roles')
            .select('user_id, role')
            .in('user_id', authorIds);

          const roleMap: Record<string, string> = {};
          rolesData?.forEach((r: any) => {
            const currentRole = roleMap[r.user_id];
            const newRole = r.role;
            if (!currentRole) {
              roleMap[r.user_id] = newRole;
            } else {
              const priority: Record<string, number> = { super_admin: 4, admin: 3, moderator: 2, member: 1 };
              if ((priority[newRole] || 0) > (priority[currentRole] || 0)) {
                roleMap[r.user_id] = newRole;
              }
            }
          });

          statusesList = statusesList.map(s => ({
            ...s,
            author_role: roleMap[s.author_id] || 'member'
          }));

          void saveCachedStatuses(currentVillage!.id, statusesList);
        }

        setOfflineLoaded(false);
        return statusesList;
      } catch (err) {
        // Network fetch failed, reading from IndexedDB cache
        const cached = await getCachedStatuses(currentVillage!.id);
        if (cached && cached.length > 0) {
          setOfflineLoaded(true);
          return cached;
        }
        throw err;
      }
    },
  });

  // Preload upcoming status media and thumbnails for instant zero-lag playback
  useEffect(() => {
    if (!statuses || statuses.length === 0) return;
    const mediaToPreload: string[] = [];
    statuses.slice(0, 10).forEach((s) => {
      if (s.thumbnail_url) mediaToPreload.push(s.thumbnail_url);
      if (s.media_url) {
        if (s.media_type === 'video') {
          mediaToPreload.push(getCloudinaryThumbnailUrl(s.media_url));
        } else {
          mediaToPreload.push(optimizeCloudinaryUrl(s.media_url));
        }
      }
    });
    if (mediaToPreload.length > 0) {
      StatusPreloader.preload(mediaToPreload);
    }
  }, [statuses]);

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
      const { data: profiles, error } = await (supabase as any)
        .from('profiles')
        .select('user_id, full_name, avatar_url')
        .eq('village_id', currentVillage!.id)
        .eq('status', 'active')
        .neq('user_id', user!.id)
        .order('full_name');
      if (error) throw error;

      // Exclude super_admin accounts from custom audience selector
      try {
        const { data: superAdminIds } = await (supabase as any).rpc('get_super_admin_ids');
        const superAdminSet = new Set((superAdminIds ?? []) as string[]);
        return ((profiles ?? []) as VillageUser[]).filter(p => !superAdminSet.has(p.user_id));
      } catch {
        return (profiles ?? []) as VillageUser[];
      }
    },
  });

  const { data: hiddenStatusIdArray = [] } = useQuery<string[]>({
    queryKey: ['village-status-hidden-ids', user?.id],
    enabled: featureAvailable && !!user?.id,
    retry: false,
    queryFn: async () => {
      if (role === 'super_admin') return []; // Super Admin sees all statuses
      const { data, error } = await (supabase as any)
        .from('village_status_hidden_users')
        .select('status_id')
        .eq('user_id', user!.id);
      if (error) {
        if (isVillageStatusSchemaMissing(error)) {
          return [];
        }
        throw error;
      }
      return (data ?? []).map((r: any) => r.status_id as string);
    },
  });

  const [nowTick, setNowTick] = React.useState(Date.now());

  React.useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const hiddenStatusIdSet = useMemo(() => {
    return new Set(Array.isArray(hiddenStatusIdArray) ? hiddenStatusIdArray : []);
  }, [hiddenStatusIdArray]);

  const visibleStatuses = useMemo(() => {
    return statuses.filter((status) => {
      if (status.is_hidden && role !== 'super_admin') return false;
      // Exclude statuses where the current user is listed in village_status_hidden_users (unless author or super_admin)
      if (status.author_id !== user?.id && role !== 'super_admin' && hiddenStatusIdSet.has(status.id)) {
        return false;
      }
      const isExpired = new Date(status.expires_at).getTime() <= nowTick;
      if (status.is_pinned) {
        if (status.pin_until) {
          return new Date(status.pin_until).getTime() > nowTick;
        }
        return true; // Pinned indefinitely
      }
      return !isExpired;
    });
  }, [statuses, hiddenStatusIdSet, user?.id, role, nowTick]);

  const viewedStatusIdSet = useMemo(() => new Set(viewedStatusIds), [viewedStatusIds]);

  // Group active statuses by author
  const groupedStatuses = useMemo(() => {
    const groups: Record<string, VillageStatus[]> = {};
    visibleStatuses.forEach((status) => {
      const key = status.author_id;
      if (!groups[key]) groups[key] = [];
      groups[key].push(status);
    });

    const list: AuthorStatuses[] = Object.entries(groups).map(([authorId, authorMems]) => {
      const sorted = [...authorMems].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      const firstStatus = sorted[0];
      const hasUnviewed = sorted.some((s) => !viewedStatusIdSet.has(s.id));

      return {
        authorId,
        authorName: statusAuthorName(firstStatus, user?.id),
        avatarUrl: firstStatus.author_role === 'super_admin' ? varadayapalliLogo : (firstStatus.profiles?.avatar_url ?? null),
        authorIsSecret: firstStatus.author_is_secret,
        statuses: sorted,
        hasUnviewed,
      };
    });

    return list.sort((a, b) => {
      const aPinned = a.statuses.some((s) => s.is_pinned);
      const bPinned = b.statuses.some((s) => s.is_pinned);
      if (aPinned !== bPinned) {
        return aPinned ? -1 : 1;
      }
      if (a.hasUnviewed !== b.hasUnviewed) {
        return a.hasUnviewed ? -1 : 1;
      }
      const aTime = Math.max(...a.statuses.map((s) => new Date(s.created_at).getTime()));
      const bTime = Math.max(...b.statuses.map((s) => new Date(s.created_at).getTime()));
      return bTime - aTime;
    });
  }, [visibleStatuses, viewedStatusIdSet, user?.id]);

  const currentAuthorGroup = useMemo(() => {
    if (!activeStory) return null;
    return groupedStatuses.find((g) => g.authorId === activeStory.authorId) ?? null;
  }, [groupedStatuses, activeStory]);

  const viewerStatus = useMemo(() => {
    if (!activeStory || !currentAuthorGroup) return null;
    return currentAuthorGroup.statuses.find((s) => s.id === activeStory.statusId) ?? null;
  }, [currentAuthorGroup, activeStory]);

  const currentStatusIndex = useMemo(() => {
    if (!currentAuthorGroup || !viewerStatus) return -1;
    return currentAuthorGroup.statuses.findIndex((s) => s.id === viewerStatus.id);
  }, [currentAuthorGroup, viewerStatus]);

  const canSeeInsights = !!viewerStatus && (viewerStatus.author_id === user?.id || role === 'super_admin');

  const { data: viewerInsights } = useQuery<{ views: StatusView[]; reactions: StatusReaction[] }>({
    queryKey: ['village-status-insights', viewerStatus?.id],
    enabled: !!viewerStatus?.id,
    retry: false,
    queryFn: async () => {
      const queries: [Promise<any>, Promise<any>] = [
        canSeeInsights
          ? (supabase as any)
            .from('village_status_views')
            .select('user_id, viewed_at, watched_duration, completed, rewatch_count, profiles:profiles!village_status_views_user_id_fkey(full_name, avatar_url)')
            .eq('status_id', viewerStatus!.id)
            .order('viewed_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        (supabase as any)
          .from('village_status_reactions')
          .select('user_id, reaction, profiles:profiles!village_status_reactions_user_id_fkey(full_name, avatar_url)')
          .eq('status_id', viewerStatus!.id),
      ];

      const [viewsRes, reactionsRes] = await Promise.all(queries);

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
      let superAdminSet = new Set<string>();
      try {
        const { data: superAdminIds } = await (supabase as any).rpc('get_super_admin_ids');
        superAdminSet = new Set((superAdminIds ?? []) as string[]);
      } catch { }

      const rawViews = (viewsRes.data ?? []) as StatusView[];
      const filteredViews = rawViews.filter((v: any) => {
        if (!v || !v.user_id) return false;
        // Exclude status author/owner from their own views list
        if (viewerStatus && v.user_id === viewerStatus.author_id) return false;
        // Exclude super_admin accounts from views list
        if (superAdminSet.has(v.user_id) || v.user_role === 'super_admin' || v.role === 'super_admin') return false;
        return true;
      });

      return {
        views: filteredViews,
        reactions: (reactionsRes.data ?? []) as StatusReaction[],
      };
    },
  });

  const filteredVillageUsers = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    if (!query) return villageUsers;
    return villageUsers.filter((member) => (member.full_name ?? '').toLowerCase().includes(query));
  }, [memberSearch, villageUsers]);

  const canDeleteStatus = (status: VillageStatus) => {
    // 1. Owner of the status can always delete it
    if (status.author_id === user?.id) return true;

    // 2. Fetch author's role
    const authorRole = status.author_role || 'member';

    // 3. Super admin can delete ANY status
    if (role === 'super_admin') return true;

    // 4. Admin delete permission:
    if (role === 'admin' || isProtectedAdmin) {
      // Admin can delete regular member's or moderator's status, but CANNOT delete another admin's or a super admin's status
      if (authorRole === 'member' || authorRole === 'moderator') {
        return true;
      }
    }

    return false;
  };

  // Trigger floating emojis for existing reactions when status starts playing
  useEffect(() => {
    if (!viewerStatus?.id || !viewerInsights?.reactions || viewerInsights.reactions.length === 0) return;

    const key = `triggered-float-${viewerStatus.id}`;
    if ((window as any)[key]) return;
    (window as any)[key] = true;

    viewerInsights.reactions.forEach((r, idx) => {
      setTimeout(() => {
        if (activeStory?.statusId === viewerStatus.id) {
          triggerFloatingEmoji(r.reaction);
        }
      }, idx * 250);
    });

    return () => {
      delete (window as any)[key];
    };
  }, [viewerStatus?.id, viewerInsights?.reactions, activeStory?.statusId]);

  // Realtime subscription for instant view and reaction updates without closing/reopening viewer
  useEffect(() => {
    if (!viewerStatus?.id) return;
    const channelName = `status-insights-rt-${viewerStatus.id}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'village_status_views', filter: `status_id=eq.${viewerStatus.id}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['village-status-insights', viewerStatus.id] });
          queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'village_status_reactions', filter: `status_id=eq.${viewerStatus.id}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['village-status-insights', viewerStatus.id] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [viewerStatus?.id, currentVillage?.id, queryClient]);

  // Instant status view recording on status view (excluding status author and super_admin stealth users)
  useEffect(() => {
    if (!viewerStatus?.id || !user?.id) return;
    if (viewerStatus.author_id === user.id) return; // Author does not register as a viewer
    if (role === 'super_admin') return; // Super admin operates in stealth view mode

    const recordInstantView = async () => {
      try {
        await (supabase as any)
          .from('village_status_views')
          .upsert({
            status_id: viewerStatus.id,
            user_id: user.id,
            viewed_at: new Date().toISOString()
          }, { onConflict: 'status_id,user_id' });

        queryClient.invalidateQueries({ queryKey: ['village-statuses-viewed', currentVillage?.id, user?.id] });
        queryClient.invalidateQueries({ queryKey: ['village-status-insights', viewerStatus.id] });
      } catch (e) {
        console.warn('Instant status view tracking error', e);
      }
    };

    recordInstantView();
  }, [viewerStatus?.id, user?.id, role, currentVillage?.id, queryClient]);

  // Status row expiration cleanup is handled server-side by PostgreSQL pg_cron
  // and Cloudinary media deletion is handled automatically by tr_cloudinary_cleanup trigger.

  // Handle multiple media file selections
  const handleMediaFilesSelect = async (files: File[]) => {
    const validFiles = files.filter(f => f && f.size > 0);
    if (!validFiles.length) return;

    const newItems: StatusMediaItem[] = [];
    for (const file of validFiles) {
      const type = getMediaType(file);
      let preview = '';
      try {
        preview = URL.createObjectURL(file);
      } catch {
        preview = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string) || '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });
      }

      let duration = 0;
      if (type === 'video') {
        try {
          const meta = await getVideoMetadata(file);
          duration = meta.duration;
        } catch { }
      } else if (type === 'audio') {
        try {
          const audio = document.createElement('audio');
          audio.src = preview;
          await new Promise<void>((resolve) => {
            audio.onloadedmetadata = () => {
              duration = audio.duration;
              resolve();
            };
            audio.onerror = () => resolve();
          });
        } catch { }
      }

      newItems.push({
        id: Math.random().toString(36).substring(2) + Date.now(),
        file,
        preview,
        type,
        content: content.trim() ? content.trim() : '',
        trimStart: 0,
        trimEnd: type === 'video' ? Math.min(duration, getMaxClipSeconds(role)) : 0,
        duration,
        filmstrip: [],
      });
    }

    if (newItems.length > 0) {
      const targetIndex = statusMediaItems.length;
      const firstNew = newItems[0];
      setMediaFile(firstNew.file);
      setMediaPreview(firstNew.preview);
      setStatusMediaItems((prev) => [...prev, ...newItems]);
      setSelectedItemIndex(targetIndex);
    }
  };

  const handleAddMusic = (file: File) => {
    if (selectedItemIndex === -1) return;
    setStatusMediaItems((prev) => prev.map((item, idx) =>
      idx === selectedItemIndex
        ? { ...item, audioFile: file, audioPreview: URL.createObjectURL(file) }
        : item
    ));
    toast.success(`Background music added: ${file.name}`);
  };

  // Sync active selection to local states for preview player/trimmer
  useEffect(() => {
    if (selectedItemIndex !== -1 && statusMediaItems[selectedItemIndex]) {
      const currentItem = statusMediaItems[selectedItemIndex];
      setContent(currentItem.content);
      setTrimStart(currentItem.trimStart);
      setTrimEnd(currentItem.trimEnd);
      setVideoDuration(currentItem.duration);
      setMediaFile(currentItem.file);
      setMediaPreview(currentItem.preview);

      if (currentItem.type === 'video') {
        if (currentItem.filmstrip.length === 0) {
          setFilmstripLoading(true);
          extractFilmstripThumbnails(currentItem.file, 10)
            .then((thumbs) => {
              setStatusMediaItems(prev => prev.map((item, idx) =>
                idx === selectedItemIndex ? { ...item, filmstrip: thumbs } : item
              ));
              setFilmstrip(thumbs);
            })
            .catch(() => setFilmstrip([]))
            .finally(() => setFilmstripLoading(false));
        } else {
          setFilmstrip(currentItem.filmstrip);
        }
        const est = estimateProcessingTime(currentItem.file.size, currentItem.trimEnd - currentItem.trimStart, 'video');
        setSizeEstimation(est);
      } else {
        setFilmstrip([]);
        setSizeEstimation(null);
      }
    } else {
      setMediaFile(null);
      setMediaPreview(null);
      setTrimStart(0);
      setTrimEnd(0);
      setVideoDuration(0);
      setFilmstrip([]);
      setSizeEstimation(null);
    }
  }, [selectedItemIndex]);

  const resetComposer = () => {
    cancelVoiceRecording();
    setContent('');
    setDurationHours(DEFAULT_DURATION_HOURS);
    setBackground(STATUS_BACKGROUNDS[0]);
    setSelectedFont('font-sans');
    setMediaFile(null);
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaPreview(null);
    setUploadProgress(0);
    setExcludedUserIds([]);
    setMemberSearch('');
    setTrimStart(0);
    setTrimEnd(0);
    setVideoDuration(0);
    // Revoke all created URLs for multi items
    statusMediaItems.forEach((item) => {
      try { URL.revokeObjectURL(item.preview); } catch { }
      if (item.audioPreview) {
        try { URL.revokeObjectURL(item.audioPreview); } catch { }
      }
    });
    setStatusMediaItems([]);
    setSelectedItemIndex(-1);
    // Reset announcement config
    setIsAnnouncement(false);
    setIsEmergency(false);
    setPriorityLevel(0);
    setIsPinned(false);
    setPinPriority(0);
    setPinUntil(null);
    setCustomHighlightColor(null);
    setPrivacyType("everyone");
    setFontListOpen(false);
    setAnnouncementOpen(false);
  };

  const clearMedia = () => {
    if (selectedItemIndex !== -1) {
      const item = statusMediaItems[selectedItemIndex];
      try { URL.revokeObjectURL(item.preview); } catch { }
      if (item.audioPreview) {
        try { URL.revokeObjectURL(item.audioPreview); } catch { }
      }
      const nextItems = statusMediaItems.filter((_, idx) => idx !== selectedItemIndex);
      setStatusMediaItems(nextItems);
      if (nextItems.length > 0) {
        setSelectedItemIndex(Math.max(0, selectedItemIndex - 1));
      } else {
        setSelectedItemIndex(-1);
        setMediaFile(null);
        setMediaPreview(null);
        setTrimStart(0);
        setTrimEnd(0);
        setVideoDuration(0);
        setFilmstrip([]);
        setSizeEstimation(null);
      }
    } else {
      setMediaFile(null);
      setMediaPreview(null);
      setTrimStart(0);
      setTrimEnd(0);
      setVideoDuration(0);
      setFilmstrip([]);
      setSizeEstimation(null);
    }
  };

  // ─── Trim bar drag handlers (pointer-capture, no stale-closure issues) ───────
  const maxClipSec = getMaxClipSeconds(role);
  const maxClipSecRef = useRef(maxClipSec);
  maxClipSecRef.current = maxClipSec;

  // Called by each handle's onPointerMove after pointer capture
  const onTrimHandleMove = useCallback(
    (handle: 'start' | 'end', clientX: number) => {
      if (!trimBarRef.current || videoDurationRef.current <= 0) return;
      const rect = trimBarRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const timeSec = ratio * videoDurationRef.current;

      if (handle === 'start') {
        const newStart = Math.max(0, Math.min(timeSec, trimEndRef.current - 0.5));
        setTrimStart(newStart);
        trimStartRef.current = newStart;
        let newEnd = trimEndRef.current;
        // Push end inward if selection exceeds role limit
        if (trimEndRef.current - newStart > maxClipSecRef.current) {
          newEnd = Math.min(videoDurationRef.current, newStart + maxClipSecRef.current);
          setTrimEnd(newEnd);
          trimEndRef.current = newEnd;
        }
        if (selectedItemIndexRef.current !== -1) {
          setStatusMediaItems(prev => prev.map((item, idx) =>
            idx === selectedItemIndexRef.current ? { ...item, trimStart: newStart, trimEnd: newEnd } : item
          ));
        }
        if (trimmerVideoRef.current) trimmerVideoRef.current.currentTime = newStart;
      } else {
        const clampedEnd = Math.min(
          videoDurationRef.current,
          Math.max(timeSec, trimStartRef.current + 0.5)
        );
        const newEnd = Math.min(clampedEnd, trimStartRef.current + maxClipSecRef.current);
        setTrimEnd(newEnd);
        trimEndRef.current = newEnd;
        if (selectedItemIndexRef.current !== -1) {
          setStatusMediaItems(prev => prev.map((item, idx) =>
            idx === selectedItemIndexRef.current ? { ...item, trimEnd: newEnd } : item
          ));
        }
        if (trimmerVideoRef.current) trimmerVideoRef.current.currentTime = newEnd;
      }
    },
    [] // intentionally empty — all values are read from refs
  );


  const cancelVoiceRecording = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.stop();
      } catch {}
    }
    if (audioStreamRef.current) {
      try {
        audioStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch {}
      audioStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsRecording(false);
    setRecordingDuration(0);
    recordingDurationRef.current = 0;
  };

  const startVoiceRecording = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.error('Voice recording is not supported on this device/browser');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      audioStreamRef.current = stream;
      audioChunksRef.current = [];
      recordingDurationRef.current = 0;
      setRecordingDuration(0);

      // Detect best supported audio MIME type
      let chosenMime = '';
      let chosenExt = 'weba';
      const mimeCandidates = [
        { mime: 'audio/webm;codecs=opus', ext: 'weba' },
        { mime: 'audio/webm', ext: 'weba' },
        { mime: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
        { mime: 'audio/mp4', ext: 'm4a' },
        { mime: 'audio/aac', ext: 'aac' },
        { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
        { mime: 'audio/wav', ext: 'wav' },
      ];

      if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
        for (const candidate of mimeCandidates) {
          if (MediaRecorder.isTypeSupported(candidate.mime)) {
            chosenMime = candidate.mime;
            chosenExt = candidate.ext;
            break;
          }
        }
      }

      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const chunks = audioChunksRef.current;
        const totalSize = chunks.reduce((sum, c) => sum + c.size, 0);

        // Always release hardware stream tracks
        if (audioStreamRef.current) {
          try {
            audioStreamRef.current.getTracks().forEach((track) => track.stop());
          } catch {}
          audioStreamRef.current = null;
        }

        if (!chunks.length || totalSize === 0) {
          toast.error('No audio recorded. Please check your microphone permissions.');
          setIsRecording(false);
          return;
        }

        const actualMime = recorder.mimeType || chosenMime || 'audio/webm';
        const audioBlob = new Blob(chunks, { type: actualMime });
        const ext = chosenExt || 'weba';
        const file = new File([audioBlob], `voice-status-${Date.now()}.${ext}`, { type: actualMime });
        const preview = URL.createObjectURL(audioBlob);

        const dur = Math.max(1, recordingDurationRef.current);
        const newItem: StatusMediaItem = {
          id: Math.random().toString(36).substring(2),
          file,
          preview,
          type: 'audio',
          duration: dur,
          trimStart: 0,
          trimEnd: dur,
          filmstrip: [],
          content: '',
          audioFile: null,
          audioPreview: null,
        };

        setMediaFile(file);
        setMediaPreview(preview);
        setStatusMediaItems([newItem]);
        setSelectedItemIndex(0);
        setIsRecording(false);
        toast.success(`Voice note recorded (${dur}s)`);
      };

      // Pass timeslice (200ms) to ensure continuous streaming into chunks
      recorder.start(200);
      setIsRecording(true);

      recordingTimerRef.current = window.setInterval(() => {
        recordingDurationRef.current += 1;
        setRecordingDuration(recordingDurationRef.current);
        if (recordingDurationRef.current >= 60) {
          stopVoiceRecording();
        }
      }, 1000);
    } catch (err: any) {
      console.warn('Microphone access failed:', err);
      toast.error('Could not access microphone. Please check permissions.');
      cancelVoiceRecording();
    }
  };

  const stopVoiceRecording = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        if (recorder.state === 'recording') {
          recorder.requestData();
        }
        recorder.stop();
      } catch (err) {
        console.warn('Error stopping MediaRecorder:', err);
      }
    }
  };

  const speakStatusText = (e: React.MouseEvent, text: string) => {
    e.stopPropagation();
    if (isSpeaking) {
      stopSpeaking();
      setViewerPaused(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => {
      setIsSpeaking(false);
      setViewerPaused(false);
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      setViewerPaused(false);
    };

    setViewerPaused(true);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const triggerFloatingEmoji = (emoji: string) => {
    const newParticles = Array.from({ length: 8 }).map(() => {
      const id = Math.random().toString(36).substring(2) + Date.now() + Math.random().toString(36).substring(2);
      const left = 20 + Math.random() * 60;
      const bottom = 40 + Math.random() * 40;
      const driftX = -120 + Math.random() * 240;
      const driftY = -350 - Math.random() * 150; // rise slightly higher but slower
      const rotate = -180 + Math.random() * 360;
      const scale = 0.6 + Math.random() * 0.7; // size range
      const duration = 3.2 + Math.random() * 1.6; // 3.2s - 4.8s (much slower and more graceful)
      const delay = Math.random() * 300; // staggered delay
      return { id, emoji, left, bottom, driftX, driftY, rotate, scale, duration, delay };
    });
    setFloatingEmojis((prev) => [...prev, ...newParticles]);
    setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((item) => !newParticles.some(p => p.id === item.id)));
    }, 5500); // Wait for the longer animation to complete before removing
  };

  // Preloading system
  useEffect(() => {
    if (!currentAuthorGroup || currentStatusIndex === -1) return;

    // Preload next status in current group
    if (currentStatusIndex < currentAuthorGroup.statuses.length - 1) {
      const nextStatus = currentAuthorGroup.statuses[currentStatusIndex + 1];
      if (nextStatus.media_url) {
        const link = document.createElement("link");
        link.rel = "preload";
        link.as = nextStatus.media_type === "video" ? "video" : "image";
        link.href = nextStatus.media_url;
        document.head.appendChild(link);
      }
    }

    // Preload next author's first status
    const currentAuthorIndex = groupedStatuses.findIndex((g) => g.authorId === activeStory?.authorId);
    if (currentAuthorIndex < groupedStatuses.length - 1) {
      const nextGroup = groupedStatuses[currentAuthorIndex + 1];
      const firstStatus = nextGroup.statuses[0];
      if (firstStatus.media_url) {
        const link = document.createElement("link");
        link.rel = "preload";
        link.as = firstStatus.media_type === "video" ? "video" : "image";
        link.href = firstStatus.media_url;
        document.head.appendChild(link);
      }
    }
  }, [activeStory, currentAuthorGroup, currentStatusIndex, groupedStatuses]);

  const [isPosting, setIsPosting] = useState(false);

  // IndexedDB persistent upload queue action
  const postStatusWithQueue = async () => {
    if (!currentVillage?.id || !user?.id) return;
    if (!content.trim() && statusMediaItems.length === 0 && !mediaFile) return;
    if (isPosting) return;

    try {
      setIsPosting(true);

      // Compute exact user IDs to hide based on selected privacy option
      let finalHiddenUserIds: string[] = [];

      if (privacyType === "custom_exclude") {
        // excludedUserIds state contains the user IDs explicitly selected by author to share with.
        // We hide everyone NOT in selectedSet (except author & super_admins)
        const selectedSet = new Set(excludedUserIds);
        let superAdminSet = new Set<string>();
        try {
          const { data: superAdminIds } = await (supabase as any).rpc('get_super_admin_ids');
          superAdminSet = new Set((superAdminIds ?? []) as string[]);
        } catch { }

        finalHiddenUserIds = villageUsers
          .filter(u => u.user_id !== user.id && !selectedSet.has(u.user_id) && !superAdminSet.has(u.user_id))
          .map(u => u.user_id);
      } else if (privacyType === "admin_only") {
        let adminSet = new Set<string>();
        try {
          const { data: adminIds } = await (supabase as any).rpc('get_admin_ids');
          adminSet = new Set((adminIds ?? []) as string[]);
        } catch { }

        finalHiddenUserIds = villageUsers
          .filter(u => u.user_id !== user.id && !adminSet.has(u.user_id))
          .map(u => u.user_id);
      }

      const qualityOpt = compressEnabled ? "standard" : "hd";
      const baseOptions: any = {
        isAnnouncement,
        isEmergency,
        priorityLevel,
        isPinned,
        pinPriority,
        pinUntil,
        highlightColor: customHighlightColor,
        adminVerified: role === 'admin' || role === 'super_admin',
        privacyType,
        excludedUserIds: finalHiddenUserIds,
        durationHours,
        quality: qualityOpt,
      };

      if (statusMediaItems.length > 0) {
        for (const item of statusMediaItems) {
          const itemCaption = item.content.trim() || content.trim();
          const options: any = { ...baseOptions };
          if (item.type === 'video') {
            options.trimStart = item.trimStart;
            options.trimEnd = item.trimEnd > 0 ? item.trimEnd : item.duration;
          }
          if (item.audioFile) {
            options.audioFile = item.audioFile;
          }
          await addToQueue(user.id, currentVillage.id, itemCaption, item.file, options);
        }
      } else if (mediaFile) {
        const options: any = { ...baseOptions };
        if (isVideoFile(mediaFile)) {
          options.trimStart = trimStart;
          options.trimEnd = trimEnd > 0 ? trimEnd : videoDuration;
        }
        await addToQueue(user.id, currentVillage.id, content.trim(), mediaFile, options);
      } else {
        await addToQueue(user.id, currentVillage.id, content.trim(), null, baseOptions);
      }

      toast.success('Status queued for upload!');
    } catch (err: any) {
      toast.error('Failed to queue status: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsPosting(false);
      resetComposer();
      setComposerOpen(false);
      setStatusSettingsOpen(false);
    }
  };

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

  const sendReply = useMutation({
    mutationFn: async ({ statusId, message }: { statusId: string; message: string }) => {
      if (!user?.id) throw new Error("Not logged in");
      const { error } = await (supabase as any)
        .from("village_status_replies")
        .insert({
          status_id: statusId,
          sender_id: user.id,
          message,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      setReplyText("");
      toast.success("Reply sent privately");
    },
    onError: (err: any) => {
      toast.error("Failed to send reply: " + err.message);
    }
  });


  const executeDeleteStatus = async (statusId: string) => {
    if (!statusId || deletingStatusIds.has(statusId)) return;

    // Grab media_url from current memory before removal
    const targetStatus =
      statuses.find((s) => s.id === statusId) ||
      managerGroup?.statuses.find((s) => s.id === statusId);
    const mediaUrlToDelete = targetStatus?.media_url;

    setDeletingStatusIds((prev) => {
      const next = new Set(prev);
      next.add(statusId);
      return next;
    });

    // ── 1. INSTANT OPTIMISTIC UI REMOVAL (< 1ms) ──────────────────────────
    // Remove immediately from managerGroup modal list
    setManagerGroup((prev) => {
      if (!prev) return null;
      const nextStatuses = prev.statuses.filter((s) => s.id !== statusId);
      if (nextStatuses.length === 0) {
        setStatusManagerOpen(false);
        return null;
      }
      return { ...prev, statuses: nextStatuses };
    });

    // Remove immediately from React Query memory cache so story avatars update with 0 delay
    queryClient.setQueryData<VillageStatus[]>(
      ['village-statuses', currentVillage?.id],
      (old = []) => old.filter((s) => s.id !== statusId)
    );

    // If viewer was currently showing this deleted story, close it instantly
    if (viewerStatus?.id === statusId) {
      closeViewer();
    }

    // Update IndexedDB cache asynchronously
    if (currentVillage?.id) {
      getCachedStatuses(currentVillage.id).then((cached) => {
        const nextCached = cached.filter((s) => s.id !== statusId);
        void saveCachedStatuses(currentVillage.id, nextCached);
      });
    }

    try {
      // ── 2. FAST DB DELETION (~100-200ms) ──────────────────────────────────
      const { error: dbErr } = await (supabase as any)
        .from('village_statuses')
        .delete()
        .eq('id', statusId);

      if (dbErr) throw dbErr;

      toast.success('Status deleted');

      // Media cleanup is handled automatically server-side:
      // the pg_net database trigger (on_row_deleted_or_updated_cloudinary_cleanup)
      // fires when the village_statuses row is deleted above and calls the
      // cloudinary-cleanup-webhook Edge Function to purge the asset.
    } catch (error: any) {
      console.error('Failed to delete status:', error);
      // Revert optimistic cache on failure
      queryClient.invalidateQueries({ queryKey: ['village-statuses', currentVillage?.id] });
      toast.error(error?.message || 'Failed to delete status');
    } finally {
      setDeletingStatusIds((prev) => {
        const next = new Set(prev);
        next.delete(statusId);
        return next;
      });
    }
  };

  const deleteStatus = {
    isPending: deletingStatusIds.size > 0,
    mutate: (id: string) => { void executeDeleteStatus(id); },
    mutateAsync: (id: string) => executeDeleteStatus(id),
  };


  const openStatusGroup = (group: AuthorStatuses) => {
    hasViewed90.current.clear();
    const firstUnviewed = group.statuses.find((s) => !viewedStatusIdSet.has(s.id));
    const targetStatus = firstUnviewed ?? group.statuses[0];

    setActiveStory({ authorId: group.authorId, statusId: targetStatus.id });
    setViewerProgress(0);
    setViewerPaused(false);
    setImageZoom(1);
    setImagePan({ x: 0, y: 0 });
    // View tracking registers only after 90% duration, don't mark viewed here
  };

  const goToNext = useCallback(() => {
    if (!activeStory || !currentAuthorGroup) return;
    const currentAuthorIndex = groupedStatuses.findIndex((g) => g.authorId === activeStory.authorId);
    if (currentAuthorIndex === -1) return;

    if (currentStatusIndex < currentAuthorGroup.statuses.length - 1) {
      const nextStatus = currentAuthorGroup.statuses[currentStatusIndex + 1];
      setActiveStory({ authorId: currentAuthorGroup.authorId, statusId: nextStatus.id });
      setViewerProgress(0);
    } else if (currentAuthorIndex < groupedStatuses.length - 1) {
      const nextGroup = groupedStatuses[currentAuthorIndex + 1];
      const nextStatus = nextGroup.statuses[0];
      setActiveStory({ authorId: nextGroup.authorId, statusId: nextStatus.id });
      setViewerProgress(0);
    } else {
      closeViewer();
    }
  }, [activeStory, currentAuthorGroup, currentStatusIndex, groupedStatuses]);

  const goToPrev = useCallback(() => {
    if (!activeStory || !currentAuthorGroup) return;
    const currentAuthorIndex = groupedStatuses.findIndex((g) => g.authorId === activeStory.authorId);
    if (currentAuthorIndex === -1) return;

    if (currentStatusIndex > 0) {
      const prevStatus = currentAuthorGroup.statuses[currentStatusIndex - 1];
      setActiveStory({ authorId: currentAuthorGroup.authorId, statusId: prevStatus.id });
      setViewerProgress(0);
    } else if (currentAuthorIndex > 0) {
      const prevGroup = groupedStatuses[currentAuthorIndex - 1];
      const prevStatus = prevGroup.statuses[prevGroup.statuses.length - 1];
      setActiveStory({ authorId: prevGroup.authorId, statusId: prevStatus.id });
      setViewerProgress(0);
    } else {
      setViewerProgress(0);
      if (viewerVideoRef.current) {
        viewerVideoRef.current.currentTime = 0;
        void viewerVideoRef.current.play().catch(() => { });
      }
      if (viewerAudioRef.current) {
        viewerAudioRef.current.currentTime = 0;
        void viewerAudioRef.current.play().catch(() => { });
      }
    }
  }, [activeStory, currentAuthorGroup, currentStatusIndex, groupedStatuses]);

  const goToNextAuthorGroup = useCallback(() => {
    if (!activeStory || !currentAuthorGroup) return;
    const currentAuthorIndex = groupedStatuses.findIndex((g) => g.authorId === activeStory.authorId);
    if (currentAuthorIndex >= 0 && currentAuthorIndex < groupedStatuses.length - 1) {
      const nextGroup = groupedStatuses[currentAuthorIndex + 1];
      setActiveStory({ authorId: nextGroup.authorId, statusId: nextGroup.statuses[0].id });
      setViewerProgress(0);
    } else {
      closeViewer();
    }
  }, [activeStory, currentAuthorGroup, groupedStatuses]);

  const goToPrevAuthorGroup = useCallback(() => {
    if (!activeStory || !currentAuthorGroup) return;
    const currentAuthorIndex = groupedStatuses.findIndex((g) => g.authorId === activeStory.authorId);
    if (currentAuthorIndex > 0) {
      const prevGroup = groupedStatuses[currentAuthorIndex - 1];
      setActiveStory({ authorId: prevGroup.authorId, statusId: prevGroup.statuses[0].id });
      setViewerProgress(0);
    } else {
      setViewerProgress(0);
    }
  }, [activeStory, currentAuthorGroup, groupedStatuses]);

  // Reset media loaded state on status change
  useEffect(() => {
    if (!viewerStatus?.media_url) {
      setViewerMediaLoaded(true);
    } else {
      setViewerMediaLoaded(false);
    }
  }, [viewerStatus?.id, viewerStatus?.media_url]);

  // Automatic progress advances (only when media is fully loaded and not paused)
  useEffect(() => {
    if (!viewerStatus) {
      setViewerProgress((prev) => prev === 0 ? prev : 0);
      setViewerPaused((prev) => !prev ? prev : false);
      setImageZoom((prev) => prev === 1 ? prev : 1);
      setImagePan((prev) => prev.x === 0 && prev.y === 0 ? prev : { x: 0, y: 0 });
      return;
    }

    if (viewerStatus.media_type === 'video' || viewerStatus.media_type === 'audio') {
      return;
    }

    // DO NOT progress timer while paused OR while media is still loading ("LOADING STORY...")
    if (viewerPaused || !viewerMediaLoaded) return;

    let timer: number;
    const startedAt = Date.now();
    const startProgress = viewerProgress;
    const remainingMs = Math.max(1, STATUS_AUTO_CLOSE_MS * (100 - startProgress) / 100);

    const update = () => {
      const elapsed = Date.now() - startedAt;
      const nextProgress = Math.min(100, startProgress + (elapsed / remainingMs) * (100 - startProgress));
      setViewerProgress(nextProgress);
      if (nextProgress >= 100) {
        goToNext();
      } else {
        timer = window.setTimeout(update, 100);
      }
    };

    timer = window.setTimeout(update, 100);

    return () => window.clearTimeout(timer);
  }, [viewerStatus?.id, viewerStatus?.media_type, viewerPaused, viewerMediaLoaded, goToNext]);

  // View tracking triggers when a user watches a status for at least 1 second (WhatsApp style)
  useEffect(() => {
    if (!viewerStatus?.id) return;
    if (hasViewed90.current.has(viewerStatus.id)) return;

    const t = setTimeout(() => {
      if (activeStory?.statusId === viewerStatus.id) {
        hasViewed90.current.add(viewerStatus.id);
        markViewed.mutate(viewerStatus.id);
      }
    }, 1000);

    return () => clearTimeout(t);
  }, [viewerStatus?.id, activeStory?.statusId, markViewed]);

  // Reset video loader state on status changes
  useEffect(() => {
    setVideoLoading(false);
  }, [viewerStatus?.id]);

  // Sync video/audio play-pause on user hold
  useEffect(() => {
    const video = viewerVideoRef.current;
    if (video) {
      if (viewerPaused) video.pause();
      else void video.play().catch(() => { });
    }
    const audio = viewerAudioRef.current;
    if (audio) {
      if (viewerPaused) audio.pause();
      else void audio.play().catch(() => { });
    }
  }, [viewerPaused, activeStory?.statusId]);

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

  const getTouchDistance = (touches: React.TouchList) => {
    const [first, second] = [touches[0], touches[1]];
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  };

  const getTouchCenter = (touches: React.TouchList) => ({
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

  const handleImageTouchStartNative = (event: TouchEvent) => {
    if (event.touches.length === 2) {
      setViewerPaused(true);
      imageGestureRef.current.lastDistance = Math.hypot(
        event.touches[1].clientX - event.touches[0].clientX,
        event.touches[1].clientY - event.touches[0].clientY
      );
      imageGestureRef.current.lastCenter = {
        x: (event.touches[0].clientX + event.touches[1].clientX) / 2,
        y: (event.touches[0].clientY + event.touches[1].clientY) / 2,
      };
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

  const handleImageTouchMoveNative = (event: TouchEvent) => {
    if (event.touches.length === 2) {
      event.preventDefault();
      const distance = Math.hypot(
        event.touches[1].clientX - event.touches[0].clientX,
        event.touches[1].clientY - event.touches[0].clientY
      );
      const center = {
        x: (event.touches[0].clientX + event.touches[1].clientX) / 2,
        y: (event.touches[0].clientY + event.touches[1].clientY) / 2,
      };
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

  const handleImageTouchEndNative = () => {
    imageGestureRef.current = { lastDistance: null, lastCenter: null, lastPointer: null };
    if (imageZoom <= 1) setViewerPaused(false);
  };

  useEffect(() => {
    const el = imageContainerRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      handleImageTouchStartNative(e);
    };

    const onTouchMove = (e: TouchEvent) => {
      handleImageTouchMoveNative(e);
    };

    const onTouchEnd = () => {
      handleImageTouchEndNative();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [viewerStatus?.id, imageZoom]);

  const pressTimerRef = useRef<number>(0);
  const handlePressStart = () => {
    pressTimerRef.current = Date.now();
    setViewerPaused(true);
  };

  const handlePressEnd = (e: React.MouseEvent | React.TouchEvent, action: 'prev' | 'next' | 'click') => {
    setViewerPaused(false);
    // Tap navigation (goToNext/goToPrev) is handled cleanly by useStatusGesture to prevent double skipping
  };

  // Parse typed content to suggest mentions autocomplete
  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setContent(val);
    if (selectedItemIndex !== -1) {
      setStatusMediaItems((prev) =>
        prev.map((item, idx) => (idx === selectedItemIndex ? { ...item, content: val } : item))
      );
    }
    const cursor = e.target.selectionStart;
    setTextareaCursorPosition(cursor);

    const before = val.substring(0, cursor);
    const match = before.match(/@([a-zA-Z0-9_]*)$/);
    if (match) {
      setShowMentionSuggestions(true);
      setMentionSearchText(match[1]);
    } else {
      setShowMentionSuggestions(false);
    }
  };

  useEffect(() => {
    if (!visibleStatuses.length) return;
    const params = new URLSearchParams(window.location.search);
    const statusId = params.get('status');
    if (!statusId) return;
    const found = visibleStatuses.find((status) => status.id === statusId);
    if (found) {
      const authGroup = groupedStatuses.find((g) => g.statuses.some((s) => s.id === statusId));
      if (authGroup) {
        if (!activeStory || activeStory.statusId !== found.id) {
          setActiveStory({ authorId: authGroup.authorId, statusId: found.id });
          setViewerProgress(0);
          setViewerPaused(false);
          // View tracking is handled at 90%+ duration
        }
      }
    }
  }, [visibleStatuses.length, groupedStatuses, activeStory?.statusId]);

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
      <style>{STATUS_FONTS_CSS}</style>
      {!isConnected && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-3 py-1.5 flex items-center justify-center gap-2 animate-pulse text-amber-600 dark:text-amber-400 text-xs font-semibold">
          <RefreshCw size={12} className="animate-spin" />
          <span>{t('socketDisconnected')}</span>
        </div>
      )}
      {offlineLoaded && (
        <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-3 py-1.5 flex items-center justify-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
          <Clock size={12} />
          <span>Viewing cached status updates (Offline Mode)</span>
        </div>
      )}

      {/* Status Upload Queue — WhatsApp-style floating pill */}
      {uploadJobs.length > 0 && !pillDismissed && (() => {
        const activeJobs = uploadJobs.filter(j => j.status !== 'completed');
        const failedJobs = uploadJobs.filter(j => j.status === 'failed');
        const completedJobs = uploadJobs.filter(j => j.status === 'completed');
        const uploadingJobs = uploadJobs.filter(j => ['queued', 'preparing', 'compressing', 'uploading', 'processing', 'publishing'].includes(j.status));
        const avgProgress = uploadingJobs.length > 0
          ? Math.round(uploadingJobs.reduce((acc, j) => {
              const isVideo = j.mediaType === 'video';
              if (j.status === 'compressing') return acc + (isVideo ? Math.max(1, Math.min(40, (j.compressProgress || 1) * 0.4)) : (j.compressProgress || 1));
              if (j.status === 'uploading') return acc + (isVideo ? Math.min(99, 40 + j.progress * 0.6) : j.progress);
              if (['processing', 'publishing'].includes(j.status)) return acc + 95;
              return acc;
            }, 0) / uploadingJobs.length)
          : 100;
        const allDone = uploadingJobs.length === 0;

        return (
          <StatusUploadPill
            jobs={uploadJobs}
            activeCount={activeJobs.length}
            completedCount={completedJobs.length}
            failedCount={failedJobs.length}
            uploadingCount={uploadingJobs.length}
            avgProgress={avgProgress}
            allDone={allDone}
            onPause={pauseJob}
            onResume={resumeJob}
            onCancel={cancelJob}
            onRetry={async (id) => { await retryQueueItem(id); }}
            onDismiss={() => setPillDismissed(true)}
          />
        );
      })()}

      <section className="border-b border-border bg-card/95 px-3 py-2 shadow-sm">
        <div className="flex items-center gap-3 overflow-x-auto">
          {(() => {
            const activeUploadJobs = uploadJobs.filter(j =>
              ['queued', 'preparing', 'compressing', 'uploading', 'processing', 'publishing'].includes(j.status)
            );
            const isUploading = activeUploadJobs.length > 0;
            const overallProgress = isUploading
              ? Math.round(activeUploadJobs.reduce((acc, j) => {
                  const isVideo = j.mediaType === 'video';
                  if (j.status === 'compressing') return acc + (isVideo ? Math.max(1, Math.min(40, (j.compressProgress || 1) * 0.4)) : (j.compressProgress || 1));
                  if (j.status === 'uploading') return acc + (isVideo ? Math.min(99, 40 + j.progress * 0.6) : j.progress);
                  if (['processing', 'publishing'].includes(j.status)) return acc + 95;
                  return acc;
                }, 0) / activeUploadJobs.length)
              : 0;
            const allUploadsComplete = uploadJobs.length > 0 && activeUploadJobs.length === 0;
            const RADIUS = 26;
            const CIRCUM = 2 * Math.PI * RADIUS;
            const dashOffset = CIRCUM - (overallProgress / 100) * CIRCUM;

            return canPostStatus ? (
              <button
                onClick={() => setComposerOpen(true)}
                className="group relative flex w-16 flex-shrink-0 flex-col items-center gap-1 transition-transform active:scale-95 duration-200"
              >
                <span className="relative flex h-14 w-14 items-center justify-center">
                  {/* SVG circular progress ring — WhatsApp-style */}
                  {(isUploading || allUploadsComplete) && (
                    <svg
                      className="absolute inset-0 -rotate-90"
                      width="56" height="56" viewBox="0 0 56 56"
                    >
                      {/* Track */}
                      <circle cx="28" cy="28" r={RADIUS} fill="none" stroke="#d1fae5" strokeWidth="2.5" />
                      {/* Progress arc */}
                      <circle
                        cx="28" cy="28" r={RADIUS} fill="none"
                        stroke={allUploadsComplete ? "#10b981" : "#059669"}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeDasharray={CIRCUM}
                        strokeDashoffset={allUploadsComplete ? 0 : dashOffset}
                        className="transition-all duration-300"
                      />
                    </svg>
                  )}
                  {/* Avatar circle */}
                  <span className={`relative z-10 flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground transition-colors ${isUploading ? 'ring-2 ring-emerald-300 ring-offset-1' : 'border-2 border-dashed border-muted-foreground/30 group-hover:border-emerald-500'}`}>
                    {allUploadsComplete ? (
                      <span className="flex h-full w-full items-center justify-center bg-emerald-50 text-emerald-600">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      </span>
                    ) : isUploading ? (
                      <span className="flex h-full w-full items-center justify-center bg-emerald-50">
                        <svg className="animate-spin text-emerald-600" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="9" stroke="#d1fae5" /><path d="M12 3a9 9 0 0 1 9 9" /></svg>
                      </span>
                    ) : profile?.avatar_url ? (
                      <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Plus size={20} className="transition-transform group-hover:rotate-90 duration-300 group-hover:text-emerald-600" />
                    )}
                  </span>
                  {/* Green + badge when not uploading */}
                  {!isUploading && !allUploadsComplete && profile?.avatar_url && (
                    <span className="absolute bottom-0 right-0 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-card shadow-sm">
                      <Plus size={12} strokeWidth={3} />
                    </span>
                  )}
                  {/* Upload count badge */}
                  {isUploading && (
                    <span className="absolute -top-0.5 -right-0.5 z-20 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[9px] font-bold text-white shadow-md">
                      {activeUploadJobs.length}
                    </span>
                  )}
                </span>
                <span className="w-full truncate text-center text-[10px] font-semibold text-muted-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                  {isUploading ? `${overallProgress}%` : allUploadsComplete ? 'Posted ✓' : 'Add Status'}
                </span>
              </button>
            ) : null;
          })()}


          {isLoading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 size={14} className="animate-spin" /> Loading status
            </div>
          ) : groupedStatuses.length === 0 ? (
            <p className="py-4 text-xs text-muted-foreground">No active village status</p>
          ) : (
            groupedStatuses.map((group) => {
              const viewed = !group.hasUnviewed;
              const firstStatus = group.statuses[0];
              const isPinnedGroup = group.statuses.some(s => s.is_pinned);
              const isOwnGroup = group.authorId === user?.id;
              const canDeleteGroup = canDeleteStatus(firstStatus);

              // Status creation time ago: show time elapsed since the latest status in this group was posted
              const latestCreated = group.statuses.reduce<Date | null>((max, s) => {
                const d = new Date(s.created_at);
                return max === null || d > max ? d : max;
              }, null);
              const createdMsAgo = latestCreated ? Math.max(0, Date.now() - latestCreated.getTime()) : 0;
              const timeAgoBadge = createdMsAgo < 60000
                ? 'now'
                : createdMsAgo < 3600000
                  ? `${Math.floor(createdMsAgo / 60000)}m`
                  : createdMsAgo < 86400000
                    ? `${Math.floor(createdMsAgo / 3600000)}h`
                    : `${Math.floor(createdMsAgo / 86400000)}d`;

              return (
                <div key={group.authorId} className="relative flex-shrink-0">
                  <button
                    onClick={() => openStatusGroup(group)}
                    className="group flex w-16 flex-col items-center gap-1 transition-transform active:scale-95 duration-200"
                  >
                    <span
                      className={`flex h-14 w-14 items-center justify-center rounded-full p-0.5 transition-all duration-300 ${isPinnedGroup
                          ? 'bg-amber-400 shadow-md ring-2 ring-amber-400/20'
                          : viewed
                            ? 'bg-muted group-hover:bg-muted-foreground/30'
                            : 'bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-500 shadow-sm group-hover:shadow-emerald-500/20'
                        }`}
                    >
                      <span
                        className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-card text-white"
                        style={{ background: getStatusBg(firstStatus.background) }}
                      >
                        {firstStatus.media_url && firstStatus.media_type === 'image' ? (
                          <img src={optimizeCloudinaryUrl(firstStatus.media_url)} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-110 duration-500" />
                        ) : firstStatus.media_url && firstStatus.media_type === 'video' ? (
                          <img src={firstStatus.thumbnail_url || getCloudinaryThumbnailUrl(firstStatus.media_url)} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-110 duration-500" />
                        ) : firstStatus.media_url && firstStatus.media_type === 'audio' ? (
                          <FileAudio size={20} className="transition-transform group-hover:scale-110 duration-300" />
                        ) : (
                          <span className={`px-1 text-center text-[10px] font-extrabold leading-tight tracking-tight break-words line-clamp-3 ${getStatusFont(firstStatus.background)}`}>
                            {firstStatus.content}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="w-full truncate text-center text-[10px] font-semibold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors flex items-center justify-center gap-0.5">
                      {group.authorName}
                      {isPinnedGroup && <Pin size={8} className="text-amber-500 rotate-45" />}
                    </span>
                    {/* Time ago badge */}
                    {timeAgoBadge && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-1.5 py-0.5 text-[8px] font-bold text-white/80 pointer-events-none">
                        {timeAgoBadge}
                      </span>
                    )}
                  </button>

                  {/* Delete / Options button — always visible to owner/admin even when not playing */}
                  {isOwnGroup ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setManagerGroup(group);
                        setStatusManagerOpen(true);
                      }}
                      className="absolute -top-1 -right-1 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md ring-1 ring-white transition-opacity duration-200 active:scale-90"
                      title="Manage my statuses"
                      aria-label="Manage my statuses"
                    >
                      <MoreVertical size={10} />
                    </button>
                  ) : (
                    canDeleteGroup && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm('Delete this status? This cannot be undone.')) {
                            void executeDeleteStatus(firstStatus.id);
                          }
                        }}
                        disabled={deletingStatusIds.has(firstStatus.id)}
                        className="absolute -top-1 -right-1 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow-md ring-1 ring-white transition-opacity duration-200 active:scale-90"
                        title="Delete status"
                        aria-label="Delete status"
                      >
                        {deletingStatusIds.has(firstStatus.id) ? (
                          <Loader2 size={9} className="animate-spin" />
                        ) : (
                          <Trash2 size={9} />
                        )}
                      </button>
                    )
                  )}
                </div>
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

            <div className="space-y-3 overflow-y-auto px-4 pb-4 relative">
              <div className="relative rounded-2xl p-4 text-white shadow-inner min-h-[12rem] flex flex-col justify-center" style={{ background }}>
                {mediaPreview && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearMedia();
                    }}
                    className="absolute right-6 top-6 z-50 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black hover:text-red-400 shadow-md ring-1 ring-white/20 transition-all active:scale-90"
                    title="Remove media"
                    aria-label="Remove media"
                  >
                    <Trash2 size={14} />
                  </button>
                )}

                {mediaPreview ? (
                  mediaFile && isVideoFile(mediaFile) ? (
                    // ── WhatsApp-style Video Trimmer ───────────────────────
                    <div className="flex flex-col gap-0 rounded-xl overflow-hidden bg-black">
                      {/* Preview player */}
                      <video
                        ref={trimmerVideoRef}
                        src={mediaPreview}
                        className="w-full max-h-48 object-contain bg-black"
                        playsInline
                        muted={false}
                        controls={false}
                        onClick={(e) => {
                          const v = e.currentTarget;
                          v.paused ? v.play().catch(() => { }) : v.pause();
                        }}
                        onTimeUpdate={(e) => {
                          const v = e.currentTarget;
                          if (v.currentTime >= trimEnd) {
                            v.pause();
                            v.currentTime = trimStart;
                          }
                        }}
                      />

                      {/* Trimmer bar */}
                      <div className="px-3 py-2 bg-zinc-900 space-y-2">
                        {/* Role limit badge */}
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-white/50">Trim your clip</span>
                          <span className="bg-emerald-700 text-white px-2 py-0.5 rounded-full font-bold">
                            Max {maxClipSec >= 600 ? '10 min' : `${maxClipSec}s`} · {(role === 'super_admin' || role === 'admin') ? 'Admin' : role === 'moderator' ? 'Moderator' : 'Member'}
                          </span>
                        </div>

                        {/* Selected time readout */}
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono text-emerald-400 font-bold">{trimStart.toFixed(1)}s</span>
                          <span className="text-xs font-bold text-white">
                            {(trimEnd - trimStart).toFixed(1)}s selected
                          </span>
                          <span className="text-xs font-mono text-emerald-400 font-bold">{trimEnd.toFixed(1)}s</span>
                        </div>

                        {/* Filmstrip + drag handles */}
                        <div
                          ref={trimBarRef}
                          className="relative h-14 w-full rounded-lg overflow-hidden select-none touch-none"
                        >
                          {/* Filmstrip images */}
                          <div className="absolute inset-0 flex">
                            {filmstripLoading
                              ? Array.from({ length: 10 }).map((_, i) => (
                                <div key={i} className="flex-1 h-full bg-zinc-800 animate-pulse" />
                              ))
                              : filmstrip.filter(Boolean).length > 0
                                ? filmstrip.map((src, i) =>
                                  src ? (
                                    <img
                                      key={i}
                                      src={src}
                                      alt=""
                                      className="flex-1 h-full object-cover"
                                      style={{ minWidth: 0 }}
                                    />
                                  ) : (
                                    <div key={i} className="flex-1 h-full bg-zinc-700" />
                                  )
                                )
                                : Array.from({ length: 10 }).map((_, i) => (
                                  <div key={i} className="flex-1 h-full bg-zinc-700" />
                                ))}
                          </div>

                          {/* Dark overlay outside selected region */}
                          {videoDuration > 0 && (
                            <>
                              <div
                                className="absolute inset-y-0 left-0 bg-black/70"
                                style={{ width: `${(trimStart / videoDuration) * 100}%` }}
                              />
                              <div
                                className="absolute inset-y-0 right-0 bg-black/70"
                                style={{ width: `${((videoDuration - trimEnd) / videoDuration) * 100}%` }}
                              />
                            </>
                          )}

                          {/* Selected region border */}
                          {videoDuration > 0 && (
                            <div
                              className="absolute inset-y-0 border-2 border-emerald-400 rounded pointer-events-none"
                              style={{
                                left: `${(trimStart / videoDuration) * 100}%`,
                                width: `${((trimEnd - trimStart) / videoDuration) * 100}%`,
                              }}
                            />
                          )}

                          {/* Start handle — pointer capture keeps events even when pointer moves fast */}
                          {videoDuration > 0 && (
                            <div
                              className="absolute top-0 bottom-0 w-6 flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                              style={{ left: `calc(${(trimStart / videoDuration) * 100}% - 12px)` }}
                              onPointerDown={(e) => {
                                e.preventDefault();
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                              }}
                              onPointerMove={(e) => {
                                if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
                                onTrimHandleMove('start', e.clientX);
                              }}
                              onPointerUp={(e) => {
                                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                              }}
                            >
                              <div className="w-4 h-full bg-emerald-500 rounded-l-md flex items-center justify-center shadow-lg">
                                <div className="flex flex-col gap-0.5">
                                  <div className="w-0.5 h-3 bg-white/80 rounded" />
                                  <div className="w-0.5 h-3 bg-white/80 rounded" />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* End handle */}
                          {videoDuration > 0 && (
                            <div
                              className="absolute top-0 bottom-0 w-6 flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                              style={{ left: `calc(${(trimEnd / videoDuration) * 100}% - 12px)` }}
                              onPointerDown={(e) => {
                                e.preventDefault();
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                              }}
                              onPointerMove={(e) => {
                                if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
                                onTrimHandleMove('end', e.clientX);
                              }}
                              onPointerUp={(e) => {
                                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                              }}
                            >
                              <div className="w-4 h-full bg-emerald-500 rounded-r-md flex items-center justify-center shadow-lg">
                                <div className="flex flex-col gap-0.5">
                                  <div className="w-0.5 h-3 bg-white/80 rounded" />
                                  <div className="w-0.5 h-3 bg-white/80 rounded" />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Quality & Quick seek buttons */}
                        <div className="flex justify-center gap-2 items-center">
                          <button
                            type="button"
                            onClick={() => setCompressEnabled(!compressEnabled)}
                            className={`flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-bold transition-colors ${compressEnabled ? 'bg-emerald-700/80 text-emerald-100 hover:bg-emerald-600' : 'bg-gray-700/80 text-gray-300 hover:bg-gray-600'}`}
                          >
                            {compressEnabled ? '⚡ Fast Upload' : '✨ HD Quality'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { if (trimmerVideoRef.current) { trimmerVideoRef.current.currentTime = trimStart; trimmerVideoRef.current.play().catch(() => { }); } }}
                            className="flex items-center gap-1 rounded-full bg-emerald-700/80 px-3 py-1 text-[10px] text-white font-bold hover:bg-emerald-600 transition-colors"
                          >
                            ▶ Preview clip
                          </button>
                          <button
                            type="button"
                            onClick={() => { setTrimStart(0); setTrimEnd(Math.min(videoDuration, maxClipSec)); }}
                            className="rounded-full border border-white/20 px-3 py-1 text-[10px] text-white/70 hover:bg-white/10 transition-colors"
                          >
                            Reset
                          </button>
                        </div>

                        {/* Duration warning */}
                        {trimEnd - trimStart > maxClipSec && (
                          <p className="text-[10px] text-red-400 text-center font-semibold">
                            ⚠ Selection exceeds {maxClipSec}s limit — drag end handle left
                          </p>
                        )}
                      </div>
                    </div>
                  ) : mediaFile && isAudioFile(mediaFile) ? (
                    <div className="relative flex min-h-44 flex-col items-center justify-center gap-3 rounded-2xl bg-black/40 p-5 border border-white/10 backdrop-blur-md">
                      <button
                        type="button"
                        onClick={clearMedia}
                        className="absolute top-3 right-3 h-7 w-7 rounded-full bg-black/60 text-white/80 hover:text-white hover:bg-black/90 flex items-center justify-center transition-colors shadow-md"
                        title="Remove audio"
                      >
                        <X size={14} />
                      </button>

                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30">
                        <FileAudio size={28} />
                      </div>

                      <div className="text-center">
                        <p className="text-xs font-bold text-white">Voice Note / Audio Status</p>
                        <p className="text-[10px] text-white/60">Ready to post</p>
                      </div>

                      <audio
                        src={mediaPreview}
                        className="w-full max-w-xs mt-1"
                        controls
                        preload="auto"
                      />
                    </div>
                  ) : (
                    <div className="relative flex justify-center items-center">
                      <img src={mediaPreview} alt="" className="max-h-64 w-full rounded-xl object-contain" />

                      {/* Background music overlay button */}
                      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            musicFileRef.current?.click();
                          }}
                          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold shadow-lg transition-all active:scale-95 ${statusMediaItems[selectedItemIndex]?.audioFile
                              ? 'bg-amber-500 text-white hover:bg-amber-600'
                              : 'bg-black/60 text-white hover:bg-black/80'
                            }`}
                        >
                          <span>🎵</span>
                          <span>
                            {statusMediaItems[selectedItemIndex]?.audioFile
                              ? `Music: ${statusMediaItems[selectedItemIndex].audioFile.name.slice(0, 15)}...`
                              : 'Add background music'}
                          </span>
                          {statusMediaItems[selectedItemIndex]?.audioFile && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                setStatusMediaItems(prev => prev.map((item, idx) =>
                                  idx === selectedItemIndex
                                    ? { ...item, audioFile: null, audioPreview: null }
                                    : item
                                ));
                              }}
                              className="ml-1.5 shrink-0 rounded-full bg-black/40 hover:bg-black/80 p-0.5 flex items-center justify-center"
                              title="Remove music"
                            >
                              <X size={10} />
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  )
                ) : isRecording ? (
                  <div className="flex flex-col items-center justify-center gap-3 min-h-[10rem] p-4 text-center">
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-xl shadow-red-600/40">
                      <div className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-75" />
                      <Mic size={28} className="relative z-10" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">Recording Voice Status</p>
                      <p className="text-xs font-mono text-white/80 font-bold mt-0.5">{recordingDuration}s / 60s</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <button
                        type="button"
                        onClick={cancelVoiceRecording}
                        className="rounded-full bg-black/40 text-white/80 hover:bg-black/60 px-3.5 py-1.5 text-xs font-bold transition-all active:scale-95"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={stopVoiceRecording}
                        className="rounded-full bg-emerald-500 text-white px-5 py-1.5 text-xs font-bold shadow-lg hover:bg-emerald-600 transition-all active:scale-95 flex items-center gap-1.5"
                      >
                        <span>✓ Stop & Save</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="relative">
                    <textarea
                      value={content}
                      onChange={handleContentChange}
                      placeholder="Type a status..."
                      className={`min-h-40 w-full resize-none bg-transparent text-2xl font-extrabold text-center outline-none placeholder:text-white/70 ${selectedFont}`}
                    />

                    {/* Mentions autocomplete dropdown suggestions */}
                    {showMentionSuggestions && filteredVillageUsers.length > 0 && (
                      <div className="absolute z-50 left-2 right-2 bottom-full mb-1 max-h-36 overflow-y-auto rounded-xl border border-border bg-card text-foreground shadow-2xl p-1 text-xs">
                        {filteredVillageUsers.map((member) => (
                          <button
                            key={member.user_id}
                            type="button"
                            onClick={() => {
                              const before = content.slice(0, textareaCursorPosition).replace(/@[a-zA-Z0-9_]*$/, `@${member.full_name?.replace(/\s+/g, '')} `);
                              const after = content.slice(textareaCursorPosition);
                              setContent(before + after);
                              setShowMentionSuggestions(false);
                            }}
                            className="w-full text-left px-2.5 py-2 hover:bg-muted rounded flex items-center gap-2"
                          >
                            <div className="h-6 w-6 rounded-full bg-emerald-600 flex items-center justify-center text-[10px] text-white overflow-hidden shrink-0">
                              {member.avatar_url ? <img src={member.avatar_url} alt="" className="h-full w-full object-cover" /> : member.full_name?.charAt(0)}
                            </div>
                            <span className="font-semibold">{member.full_name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Selected clip summary */}
              {mediaFile && isVideoFile(mediaFile) && videoDuration > 0 && sizeEstimation && (
                <div className="rounded-2xl bg-muted/40 px-3 py-2.5 border border-border flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Camera size={13} className="text-emerald-600 shrink-0" />
                    <div>
                      <p className="font-bold text-foreground">
                        {trimStart.toFixed(1)}s → {trimEnd.toFixed(1)}s
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {(trimEnd - trimStart).toFixed(1)}s of {videoDuration.toFixed(0)}s total
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`font-bold px-2 py-0.5 rounded text-[10px] ${trimEnd - trimStart > maxClipSec
                        ? 'bg-red-100 dark:bg-red-950 text-red-600'
                        : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600'
                      }`}>
                      {(trimEnd - trimStart).toFixed(0)}s clip
                    </span>
                    <p className="text-[9px] text-muted-foreground mt-0.5">
                      ~{fmtSize(sizeEstimation.estimatedSize)}
                    </p>
                  </div>
                </div>
              )}

              {/* WhatsApp-style horizontal thumbnail list */}
              {statusMediaItems.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto py-2 px-1 scrollbar-thin">
                  {statusMediaItems.map((item, idx) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedItemIndex(idx)}
                      className={`relative w-16 h-16 rounded-xl overflow-hidden cursor-pointer border-2 shrink-0 ${idx === selectedItemIndex ? 'border-emerald-500 scale-105 shadow-md' : 'border-transparent'
                        }`}
                    >
                      {item.type === 'video' ? (
                        <div className="w-full h-full bg-black flex items-center justify-center relative overflow-hidden">
                          {item.filmstrip && item.filmstrip.length > 0 ? (
                            <img src={item.filmstrip[0]} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <video src={item.preview} className="w-full h-full object-cover pointer-events-none" />
                          )}
                          <span className="absolute inset-0 bg-black/25 flex items-center justify-center text-white text-xs drop-shadow-md">▶</span>
                        </div>
                      ) : item.type === 'audio' ? (
                        <div className="w-full h-full bg-slate-800 flex items-center justify-center relative">
                          <span className="text-white text-[24px]">🎵</span>
                        </div>
                      ) : (
                        <img src={item.preview} alt="" className="w-full h-full object-cover" />
                      )}

                      {/* Audio badge */}
                      {item.audioFile && (
                        <span className="absolute bottom-1 right-1 text-[10px] bg-amber-500 text-white rounded-full p-0.5 leading-none">
                          🎵
                        </span>
                      )}

                      {/* Remove button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          try { URL.revokeObjectURL(item.preview); } catch { }
                          if (item.audioPreview) {
                            try { URL.revokeObjectURL(item.audioPreview); } catch { }
                          }
                          setStatusMediaItems(prev => {
                            const next = prev.filter((_, i) => i !== idx);
                            if (idx === selectedItemIndex) {
                              setSelectedItemIndex(next.length > 0 ? Math.max(0, idx - 1) : -1);
                            } else if (idx < selectedItemIndex) {
                              setSelectedItemIndex(selectedItemIndex - 1);
                            }
                            return next;
                          });
                        }}
                        className="absolute top-0.5 right-0.5 h-4 w-4 bg-black/80 hover:bg-red-500 text-white rounded-full flex items-center justify-center shadow-md transition-colors"
                        title="Remove"
                      >
                        <X size={8} />
                      </button>
                    </div>
                  ))}

                  {/* Add more item button */}
                  <button
                    type="button"
                    onClick={() => setMediaSourceSheetOpen(true)}
                    className="w-16 h-16 rounded-xl border-2 border-dashed border-muted-foreground/30 hover:border-emerald-500 flex items-center justify-center text-muted-foreground hover:text-emerald-500 transition-colors shrink-0"
                    title="Add more media"
                  >
                    <Plus size={20} />
                  </button>
                </div>
              )}

              {mediaPreview && (
                <textarea
                  value={content}
                  onChange={handleContentChange}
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
                {!mediaPreview && !isRecording && STATUS_BACKGROUNDS.map((color) => (
                  <button
                    key={color}
                    onClick={() => setBackground(color)}
                    className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-115 ${background === color ? 'border-primary' : 'border-card ring-1 ring-border'}`}
                    style={{ background: color }}
                  />
                ))}

                {!mediaPreview && !isRecording && (
                  <div className="relative">
                    <button
                      onClick={() => setFontListOpen((o) => !o)}
                      className="rounded-xl bg-muted hover:bg-muted/80 text-foreground px-3 py-1.5 text-xs font-semibold border border-border flex items-center gap-1.5"
                    >
                      <span>Font: {STATUS_FONTS.find(f => f.value === selectedFont)?.name.split(' ')[0] ?? 'Classic'}</span>
                      <span className="text-[10px] text-muted-foreground">{fontListOpen ? '▲' : '▼'}</span>
                    </button>
                    {fontListOpen && (
                      <div className="absolute bottom-full left-0 mb-1 w-44 rounded-xl border border-border bg-card shadow-xl z-50 overflow-hidden">
                        {STATUS_FONTS.map((font) => (
                          <button
                            key={font.value}
                            onClick={() => { setSelectedFont(font.value); setFontListOpen(false); }}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-muted transition-colors ${selectedFont === font.value ? 'bg-emerald-600/10 text-emerald-600 font-bold' : 'text-foreground'}`}
                          >
                            <span className={font.value}>{font.name}</span>
                            {selectedFont === font.value && <span className="text-emerald-600">✓</span>}
                          </button>
                        ))}
                        <button
                          onClick={() => setFontListOpen(false)}
                          className="w-full text-center py-1.5 text-[10px] text-muted-foreground border-t border-border hover:bg-muted transition-colors"
                        >
                          Close
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="ml-auto flex items-center gap-1.5">
                  {!mediaPreview && !isRecording && (
                    <button
                      onClick={startVoiceRecording}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-foreground hover:bg-muted/80"
                      title="Record voice status"
                    >
                      <Mic size={14} />
                    </button>
                  )}

                  <button onClick={() => setMediaSourceSheetOpen(true)} className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/80 active:scale-95 transition-all">
                    <ImagePlus size={14} /> Media
                  </button>
                </div>

                {/* 1. Native Gallery & Albums Picker (Clean image & video MIME - opens full Albums/Photos on Android) */}
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  hidden
                  onChange={async (event) => {
                    const target = event.currentTarget;
                    const files = Array.from(target.files ?? []);
                    target.value = '';
                    if (!files.length) return;
                    await handleMediaFilesSelect(files);
                  }}
                />

                {/* 2. Device Storage & All Files (Full Storage Access Framework to browse any folder) */}
                <input
                  ref={storageInputRef}
                  type="file"
                  accept="*/*"
                  multiple
                  hidden
                  onChange={async (event) => {
                    const target = event.currentTarget;
                    const files = Array.from(target.files ?? []);
                    target.value = '';
                    if (!files.length) return;
                    await handleMediaFilesSelect(files);
                  }}
                />

                {/* 3. Direct Camera Photo/Video Capture */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*,video/*"
                  capture="environment"
                  hidden
                  onChange={async (event) => {
                    const target = event.currentTarget;
                    const files = Array.from(target.files ?? []);
                    target.value = '';
                    if (!files.length) return;
                    await handleMediaFilesSelect(files);
                  }}
                />

                {/* 4. Direct Audio & Music Picker */}
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
                  multiple
                  hidden
                  onChange={async (event) => {
                    const target = event.currentTarget;
                    const files = Array.from(target.files ?? []);
                    target.value = '';
                    if (!files.length) return;
                    await handleMediaFilesSelect(files);
                  }}
                />

                {/* 5. Legacy fileRef alias */}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  hidden
                  onChange={async (event) => {
                    const target = event.currentTarget;
                    const files = Array.from(target.files ?? []);
                    target.value = '';
                    if (!files.length) return;
                    await handleMediaFilesSelect(files);
                  }}
                />
                <input
                  ref={musicFileRef}
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(event) => {
                    const target = event.currentTarget;
                    const file = target.files?.[0] ?? null;
                    target.value = '';
                    if (file) {
                      handleAddMusic(file);
                    }
                  }}
                />
              </div>

              {/* Village Admin Announcement settings section */}
              {isAdminUser && (
                <div className="rounded-2xl border border-border bg-background overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAnnouncementOpen((o) => !o)}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-bold text-foreground hover:bg-muted/50 transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Award size={14} className="text-emerald-600" />
                      <span>Announcement Options</span>
                      {(isAnnouncement || isPinned || isEmergency) && (
                        <span className="ml-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] text-white font-black">ON</span>
                      )}
                    </span>
                    <span className="text-muted-foreground">{announcementOpen ? '▲' : '▼'}</span>
                  </button>

                  {announcementOpen && (
                    <div className="border-t border-border p-3 space-y-3">
                      <div className="flex flex-wrap gap-2 text-xs">
                        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 cursor-pointer hover:bg-muted/40">
                          <input type="checkbox" checked={isAnnouncement} onChange={(e) => setIsAnnouncement(e.target.checked)} className="accent-emerald-600" />
                          <span>Announcement</span>
                        </label>
                        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 cursor-pointer hover:bg-muted/40">
                          <input type="checkbox" checked={isEmergency} onChange={(e) => setIsEmergency(e.target.checked)} className="accent-red-600" />
                          <span className="text-red-600 font-semibold">Emergency</span>
                        </label>
                        <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 cursor-pointer hover:bg-muted/40">
                          <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="accent-amber-500" />
                          <span>Pin to top</span>
                        </label>
                      </div>

                      {isPinned && (
                        <div className="space-y-2 pt-1 text-xs border-t border-border">
                          <label className="block">
                            <span className="text-[10px] font-semibold text-muted-foreground">Pin expires (leave blank = indefinite):</span>
                            <input
                              type="datetime-local"
                              value={pinUntil ?? ""}
                              onChange={(e) => setPinUntil(e.target.value || null)}
                              className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-semibold text-muted-foreground">Highlight colour (e.g. #ef4444):</span>
                            <div className="mt-1 flex items-center gap-2">
                              <input
                                type="color"
                                value={customHighlightColor ?? '#ef4444'}
                                onChange={(e) => setCustomHighlightColor(e.target.value)}
                                className="h-8 w-10 cursor-pointer rounded border border-border bg-background p-0.5"
                              />
                              <input
                                type="text"
                                placeholder="#ef4444"
                                value={customHighlightColor ?? ""}
                                onChange={(e) => setCustomHighlightColor(e.target.value || null)}
                                className="flex-1 rounded-lg border border-border bg-background px-2 py-1.5 text-xs font-mono"
                              />
                            </div>
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Clock size={14} />
                  Status Expiration:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '1 Hour', value: 1 },
                    { label: '12 Hours', value: 12 },
                    { label: '24 Hours', value: 24 },
                    { label: '3 Days', value: 72 },
                    { label: '1 Week', value: 168 }
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDurationHours(opt.value)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition-all ${durationHours === opt.value
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-muted text-foreground hover:bg-muted/80'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStatusSettingsOpen(true)}
                className="flex w-full items-center justify-between rounded-2xl border border-border bg-background/80 px-3 py-3 text-left text-sm font-semibold text-foreground"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SlidersHorizontal size={16} className="shrink-0 text-muted-foreground" />
                  <span>Audience & Privacy</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-emerald-600 uppercase">
                  {privacyType === "everyone" ? "🌍 Everyone" : privacyType === "admin_only" ? "🔒 Admins" : `👥 Selected (${excludedUserIds.length})`}
                </span>
              </button>

              <div className="sticky bottom-0 bg-card pb-1 pt-2">
                <button
                  type="button"
                  onClick={postStatusWithQueue}
                  disabled={isPosting || (!content.trim() && statusMediaItems.length === 0 && !mediaFile)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {isPosting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  <span>{isPosting ? 'Posting…' : 'Post status'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {mediaSourceSheetOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100001] flex items-end justify-center bg-black/65 backdrop-blur-sm transition-all sm:items-center sm:p-4"
          onClick={() => setMediaSourceSheetOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl border border-border/80 bg-card p-5 shadow-2xl animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
            style={{
              paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
            }}
          >
            {/* Grab Handle */}
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted-foreground/30" />

            <div className="mb-4 text-center">
              <h3 className="text-base font-bold text-foreground">Attach Media</h3>
              <p className="text-xs text-muted-foreground">Select from Gallery, Albums, Device Folders, or Camera</p>
            </div>

            {/* WhatsApp-style Grid */}
            <div className="grid grid-cols-4 gap-3 py-2">
              {/* 1. Gallery & Albums */}
              <button
                type="button"
                onClick={async () => {
                  setMediaSourceSheetOpen(false);
                  try { await requestStoragePermission(); } catch {}
                  setTimeout(() => galleryInputRef.current?.click(), 120);
                }}
                className="group flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 text-white shadow-md shadow-purple-500/20 transition-transform active:scale-95 group-hover:scale-105">
                  <Image size={26} />
                </div>
                <span className="text-[11px] font-semibold text-foreground">Gallery</span>
                <span className="text-[9px] text-muted-foreground -mt-1">Albums</span>
              </button>

              {/* 2. Device Storage / All Folders */}
              <button
                type="button"
                onClick={async () => {
                  setMediaSourceSheetOpen(false);
                  try { await requestStoragePermission(); } catch {}
                  setTimeout(() => storageInputRef.current?.click(), 120);
                }}
                className="group flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-500/20 transition-transform active:scale-95 group-hover:scale-105">
                  <Folder size={26} />
                </div>
                <span className="text-[11px] font-semibold text-foreground">Storage</span>
                <span className="text-[9px] text-muted-foreground -mt-1">All Folders</span>
              </button>

              {/* 3. Camera Direct */}
              <button
                type="button"
                onClick={() => {
                  setMediaSourceSheetOpen(false);
                  setTimeout(() => cameraInputRef.current?.click(), 120);
                }}
                className="group flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-rose-500 to-pink-600 text-white shadow-md shadow-rose-500/20 transition-transform active:scale-95 group-hover:scale-105">
                  <Camera size={26} />
                </div>
                <span className="text-[11px] font-semibold text-foreground">Camera</span>
                <span className="text-[9px] text-muted-foreground -mt-1">Capture</span>
              </button>

              {/* 4. Audio & Music */}
              <button
                type="button"
                onClick={async () => {
                  setMediaSourceSheetOpen(false);
                  try { await requestStoragePermission(); } catch {}
                  setTimeout(() => audioInputRef.current?.click(), 120);
                }}
                className="group flex flex-col items-center gap-1.5 focus:outline-none"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/20 transition-transform active:scale-95 group-hover:scale-105">
                  <Music size={26} />
                </div>
                <span className="text-[11px] font-semibold text-foreground">Audio</span>
                <span className="text-[9px] text-muted-foreground -mt-1">Music/Files</span>
              </button>
            </div>

            <div className="mt-4 pt-3 border-t border-border/60">
              <button
                type="button"
                onClick={() => setMediaSourceSheetOpen(false)}
                className="w-full rounded-xl bg-muted py-2.5 text-xs font-bold text-muted-foreground hover:bg-muted/80 hover:text-foreground transition-colors"
              >
                Cancel
              </button>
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
                <h3 className="truncate text-base font-bold text-foreground">Status privacy setting</h3>
                <p className="text-xs text-muted-foreground">Select who can see your updates</p>
              </div>
              <button
                onClick={() => setStatusSettingsOpen(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground hover:bg-muted/80"
                title="Close settings"
                aria-label="Close settings"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto px-4 py-4">
              <div className="space-y-2">
                {[
                  { id: "everyone", label: "Everyone", desc: "All village members can see this status", icon: '🌍' },
                  { id: "admin_only", label: "Admins Only", desc: "Only village admins", icon: '🔒' },
                  { id: "custom_exclude", label: "Selected People", desc: "Choose specific members to share with", icon: '👥' },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${privacyType === opt.id
                        ? 'border-emerald-500 bg-emerald-600/10'
                        : 'border-border hover:bg-muted/30'
                      }`}
                  >
                    <input
                      type="radio"
                      name="privacy"
                      checked={privacyType === opt.id}
                      onChange={() => setPrivacyType(opt.id as any)}
                      className="mt-0.5 accent-emerald-600"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold flex items-center gap-1.5">
                        <span>{opt.icon}</span>
                        <span>{opt.label}</span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                    </div>
                    {privacyType === opt.id && <span className="shrink-0 text-emerald-600 font-black text-lg">✓</span>}
                  </label>
                ))}
              </div>

              {privacyType === "custom_exclude" && (
                <div className="rounded-2xl border border-border bg-background/80 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                      <Users size={14} className="text-emerald-600" />
                      <span>Select people to share with</span>
                    </div>
                    {excludedUserIds.length > 0 && (
                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-600/10 px-2 py-0.5 rounded-full">
                        {excludedUserIds.length} selected
                      </span>
                    )}
                  </div>
                  <input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search by name…"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <div className="max-h-[30dvh] space-y-1 overflow-y-auto">
                    {filteredVillageUsers.map((member) => {
                      const checked = excludedUserIds.includes(member.user_id);
                      return (
                        <label
                          key={member.user_id}
                          className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm cursor-pointer transition-colors ${checked ? 'bg-emerald-600/10 border border-emerald-500/30' : 'hover:bg-muted border border-transparent'
                            }`}
                        >
                          <div className="h-8 w-8 rounded-full bg-emerald-600/20 flex items-center justify-center text-xs font-bold text-emerald-700 overflow-hidden shrink-0">
                            {member.avatar_url
                              ? <img src={member.avatar_url} alt="" className="h-full w-full object-cover" />
                              : (member.full_name ?? 'V').charAt(0).toUpperCase()}
                          </div>
                          <span className="flex-1 truncate font-medium">{member.full_name ?? 'Village member'}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setExcludedUserIds((prev) =>
                                prev.includes(member.user_id)
                                  ? prev.filter((id) => id !== member.user_id)
                                  : [...prev, member.user_id]
                              )
                            }
                            className="accent-emerald-600"
                          />
                        </label>
                      );
                    })}
                    {filteredVillageUsers.length === 0 && (
                      <p className="px-2 py-4 text-xs text-muted-foreground text-center">No members found.</p>
                    )}
                  </div>
                </div>
              )}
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

      {statusManagerOpen && managerGroup && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100000] overflow-y-auto bg-black/70 p-2 backdrop-blur-sm sm:p-3 flex items-center justify-center"
          onClick={() => setStatusManagerOpen(false)}
        >
          <div
            className="relative flex max-h-[calc(100dvh-1rem)] max-w-md w-full flex-col rounded-2xl bg-card shadow-2xl sm:max-h-[calc(100dvh-2rem)] text-foreground border border-border overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
              <div>
                <h3 className="text-base font-bold text-foreground">My Status Updates</h3>
                <p className="text-xs text-muted-foreground">Manage your uploaded status items</p>
              </div>
              <button
                onClick={() => setStatusManagerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-foreground hover:bg-muted/80"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {managerGroup.statuses.map((status) => (
                <div key={status.id} className="flex items-center gap-3 p-3 rounded-xl border border-border bg-background hover:bg-muted/10 transition-colors">
                  {/* Thumbnail / Background Preview */}
                  <div
                    className="h-12 w-12 rounded-lg overflow-hidden flex items-center justify-center text-[8px] font-black text-white shrink-0 border border-border"
                    style={{ background: getStatusBg(status.background) }}
                  >
                    {status.media_url && status.media_type === 'image' ? (
                      <img src={optimizeCloudinaryUrl(status.media_url)} alt="" className="h-full w-full object-cover" />
                    ) : status.media_url && status.media_type === 'video' ? (
                      <img src={status.thumbnail_url || getCloudinaryThumbnailUrl(status.media_url)} alt="" className="h-full w-full object-cover" />
                    ) : status.media_url && status.media_type === 'audio' ? (
                      <FileAudio size={14} />
                    ) : (
                      <span className="px-1 text-center line-clamp-3 leading-tight">{status.content}</span>
                    )}
                  </div>

                  {/* Info details */}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">
                      {status.content || (status.media_type ? `${status.media_type.toUpperCase()} Status` : 'Status Update')}
                    </p>
                    <p className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                      <Clock size={9} />
                      <span>{formatDistanceToNow(new Date(status.created_at), { addSuffix: true })}</span>
                    </p>
                  </div>

                  {/* Delete button */}
                  <button
                    onClick={() => {
                      setDeleteConfirmStatusId(status.id);
                    }}
                    disabled={deletingStatusIds.has(status.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white transition-all disabled:opacity-50"
                  >
                    {deletingStatusIds.has(status.id) ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-border bg-card px-4 py-3">
              <button
                onClick={() => setStatusManagerOpen(false)}
                className="flex w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {activeStory && viewerStatus && currentAuthorGroup && typeof document !== 'undefined' && createPortal(
        <StatusPlayer
          storyCount={currentAuthorGroup.statuses.length}
          activeIndex={currentStatusIndex}
          progress={viewerProgress}
          authorName={statusAuthorName(viewerStatus, user?.id)}
          authorAvatarUrl={viewerStatus.author_role === 'super_admin' ? varadayapalliLogo : (viewerStatus.author_is_secret ? null : (viewerStatus.profiles?.avatar_url ?? null))}
          timeAgo={formatDistanceToNow(new Date(viewerStatus.created_at), { addSuffix: true })}
          isPaused={viewerPaused}
          onNext={goToNext}
          onPrev={goToPrev}
          onClose={closeViewer}
          onPauseToggle={(paused) => setViewerPaused(paused)}
          onNextAuthor={goToNextAuthorGroup}
          onPrevAuthor={goToPrevAuthorGroup}
          header={
            <StatusHeader
              authorName={statusAuthorName(viewerStatus, user?.id)}
              avatarUrl={viewerStatus.author_role === 'super_admin' ? varadayapalliLogo : (viewerStatus.author_is_secret ? null : (viewerStatus.profiles?.avatar_url ?? null))}
              timestamp={formatDistanceToNow(new Date(viewerStatus.created_at), { addSuffix: true })}
              onClose={closeViewer}
              isAnnouncement={viewerStatus.is_announcement}
              isEmergency={viewerStatus.is_emergency}
              hasContent={!!viewerStatus.content}
              isSpeaking={isSpeaking}
              onSpeakToggle={(e) => speakStatusText(e, viewerStatus.content ?? '')}
              canDelete={canDeleteStatus(viewerStatus)}
              isDeleting={viewerStatus ? deletingStatusIds.has(viewerStatus.id) : false}
              onDelete={(e) => {
                e.stopPropagation();
                setViewerPaused(true);
                setDeleteConfirmStatusId(viewerStatus.id);
              }}
            />
          }
        >
          <style>{STATUS_FONTS_CSS}</style>

          {/* Floating Emoji Bubbles Overlay */}
          <div className="absolute inset-0 pointer-events-none z-30 overflow-hidden">
            {floatingEmojis.map((item) => (
              <div
                key={item.id}
                className="absolute select-none pointer-events-none flex items-center justify-center"
                style={{
                  left: `${item.left}%`,
                  bottom: `${item.bottom}px`,
                  '--drift-x': `${item.driftX}px`,
                  '--drift-y': `${item.driftY}px`,
                  '--scale': item.scale,
                  '--rotate': `${item.rotate}deg`,
                  animation: `burstUp ${item.duration}s cubic-bezier(0.1, 0.8, 0.3, 1) ${item.delay}ms forwards`,
                } as React.CSSProperties}
              >
                <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-white/35 via-white/10 to-transparent backdrop-blur-sm border border-white/50 shadow-[0_8px_30px_rgba(255,255,255,0.28),inset_0_4px_12px_rgba(255,255,255,0.5),inset_0_-4px_12px_rgba(0,0,0,0.18)] ring-1 ring-white/15 transition-transform duration-300">
                  <div className="absolute top-1 left-2 w-4.5 h-3 bg-gradient-to-b from-white/80 to-transparent rounded-full blur-[0.3px] rotate-[-25deg] pointer-events-none" />
                  <div className="absolute bottom-1 right-2.5 w-3 h-2 bg-gradient-to-t from-white/45 to-transparent rounded-full blur-[0.8px] rotate-[15deg] pointer-events-none" />
                  <span className="text-3xl drop-shadow-[0_5px_8px_rgba(0,0,0,0.45)] filter saturate-150 transform scale-110 select-none">
                    {item.emoji}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Core Media Viewer */}
          <StatusViewer
            mediaUrl={viewerStatus.media_url ? optimizeCloudinaryUrl(viewerStatus.media_url) : null}
            mediaType={viewerStatus.media_type}
            content={viewerStatus.content}
            posterUrl={viewerStatus.thumbnail_url || getCloudinaryThumbnailUrl(viewerStatus.media_url)}
            background={viewerStatus.background}
            isPaused={viewerPaused || !viewerMediaLoaded}
            onVideoEnd={goToNext}
            onMediaLoaded={() => setViewerMediaLoaded(true)}
            onProgress={(pct) => {
              if (viewerMediaLoaded) setViewerProgress(pct);
            }}
          />

          {/* Modular Status Footer (Handles Caption, Reply, Reactions, and Views) */}
          <StatusFooter
            caption={viewerStatus.content}
            isOwnStatus={viewerStatus.author_id === user?.id}
            replyExpanded={replyExpanded}
            onExpandToggle={(expanded) => {
              setReplyExpanded(expanded);
              setViewerPaused(expanded);
            }}
            views={viewerInsights?.views ?? []}
            reactions={viewerInsights?.reactions ?? []}
            onReact={(reaction) => {
              reactStatus.mutate({ statusId: viewerStatus.id, reaction });
              triggerFloatingEmoji(reaction);
              setReplyExpanded(false);
              setViewerPaused(false);
            }}
            onReply={(message) => {
              sendReply.mutate({ statusId: viewerStatus.id, message });
            }}
          />
        </StatusPlayer>,
        document.body,
      )}

      {/* In-App Status Delete Confirmation Modal */}
      {deleteConfirmStatusId && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100005] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => {
            setDeleteConfirmStatusId(null);
            setViewerPaused(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-card p-5 text-foreground border border-border shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-bold text-foreground">Delete status?</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Are you sure you want to delete this status update?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => {
                  setDeleteConfirmStatusId(null);
                  setViewerPaused(false);
                }}
                className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground hover:bg-muted/20 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const targetId = deleteConfirmStatusId;
                  setDeleteConfirmStatusId(null);
                  setViewerPaused(false);
                  if (targetId) {
                    void executeDeleteStatus(targetId);
                  }
                }}
                disabled={deleteConfirmStatusId ? deletingStatusIds.has(deleteConfirmStatusId) : false}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 active:scale-95 transition-all disabled:opacity-50 shadow-sm"
              >
                {deleteConfirmStatusId && deletingStatusIds.has(deleteConfirmStatusId) ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Trash2 size={13} />
                )}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
