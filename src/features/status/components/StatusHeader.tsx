import React from 'react';
import { Award, Loader2, Trash2, Volume2, VolumeX } from 'lucide-react';

export interface StatusHeaderProps {
  authorName: string;
  avatarUrl: string | null;
  timestamp?: string;
  onClose: () => void;
  isAnnouncement?: boolean;
  isEmergency?: boolean;
  hasContent?: boolean;
  isSpeaking?: boolean;
  onSpeakToggle?: (e: React.MouseEvent) => void;
  canDelete?: boolean;
  isDeleting?: boolean;
  onDelete?: (e: React.MouseEvent) => void;
}

export const StatusHeader: React.FC<StatusHeaderProps> = React.memo(({
  authorName,
  avatarUrl,
  timestamp,
  onClose,
  isAnnouncement,
  isEmergency,
  hasContent,
  isSpeaking,
  onSpeakToggle,
  canDelete,
  isDeleting,
  onDelete,
}) => {
  return (
    <div
      className="flex flex-col select-none pointer-events-auto"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      {/* Top Author & Controls Bar */}
      <div className="flex items-center justify-between px-4 py-2 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-white font-bold text-xs ring-1 ring-white/30 overflow-hidden shrink-0">
            {avatarUrl ? (
              <img src={avatarUrl} alt={authorName} className="w-full h-full object-cover" />
            ) : (
              <span>{(authorName || 'V').charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-white leading-tight">
              {authorName}
            </p>
            {timestamp && (
              <p className="text-[10px] text-white/70 leading-none mt-0.5">
                {timestamp}
              </p>
            )}
          </div>
        </div>

        {/* Header Action Buttons (TTS, Delete, Close) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {hasContent && onSpeakToggle && (
            <button
              onClick={onSpeakToggle}
              className={`flex h-8 w-8 items-center justify-center rounded-full border active:scale-95 transition-all duration-200 ${
                isSpeaking
                  ? 'bg-emerald-500 text-white border-emerald-500 animate-pulse'
                  : 'bg-white/10 hover:bg-white/20 text-white border-white/10'
              }`}
              title={isSpeaking ? 'Mute reader' : 'Read aloud'}
              aria-label={isSpeaking ? 'Mute reader' : 'Read aloud'}
            >
              {isSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
          )}

          {canDelete && onDelete && (
            <button
              onClick={onDelete}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-red-500/20 hover:bg-red-500 hover:text-white text-red-400 border border-red-500/20 active:scale-95 transition-all duration-200"
              title="Delete status"
              aria-label="Delete status"
              disabled={isDeleting}
            >
              {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </button>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
            title="Close status"
            aria-label="Close status"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Announcement / Emergency Badge Banner */}
      {isAnnouncement && (
        <div className="mx-auto my-1 bg-amber-500 text-black font-extrabold text-[10px] tracking-wide uppercase px-2.5 py-0.5 rounded-full flex items-center justify-center gap-1.5 shadow-md pointer-events-none">
          <Award size={12} />
          <span>Announcement</span>
          {isEmergency && (
            <span className="bg-red-600 text-white px-1.5 py-0.5 rounded text-[8px] font-black animate-pulse">
              EMERGENCY
            </span>
          )}
        </div>
      )}
    </div>
  );
});

StatusHeader.displayName = 'StatusHeader';

