import React, { useEffect } from 'react';
import { StatusProgressBar } from './StatusProgressBar';
import { useStatusGesture } from '../hooks/useStatusGesture';

export interface StatusPlayerProps {
  storyCount: number;
  activeIndex: number;
  progress: number;
  authorName: string;
  authorAvatarUrl?: string | null;
  timeAgo?: string;
  isPaused?: boolean;
  onNext?: () => void;
  onPrev?: () => void;
  onClose?: () => void;
  onPauseToggle?: (paused: boolean) => void;
  onNextAuthor?: () => void;
  onPrevAuthor?: () => void;
  header?: React.ReactNode;
  children: React.ReactNode;
}

export const StatusPlayer: React.FC<StatusPlayerProps> = React.memo(({
  storyCount,
  activeIndex,
  progress,
  authorName,
  authorAvatarUrl,
  timeAgo,
  isPaused = false,
  onNext,
  onPrev,
  onClose,
  onPauseToggle,
  onNextAuthor,
  onPrevAuthor,
  header,
  children
}) => {
  const { isPressing, dragOffsetY, dragOffsetX, gestureHandlers } = useStatusGesture({
    onTapLeft: onPrev,
    onTapRight: onNext,
    onLongPressStart: () => onPauseToggle && onPauseToggle(true),
    onLongPressEnd: () => onPauseToggle && onPauseToggle(false),
    onSwipeDown: onClose,
    onSwipeLeft: onNextAuthor,
    onSwipeRight: onPrevAuthor,
  });

  // Keyboard navigation support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onClose) onClose();
      } else if (e.key === 'ArrowRight') {
        if (onNext) onNext();
      } else if (e.key === 'ArrowLeft') {
        if (onPrev) onPrev();
      } else if (e.key === ' ' || e.key === 'p') {
        e.preventDefault();
        if (onPauseToggle) onPauseToggle(!isPaused);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, onNext, onPrev, onPauseToggle, isPaused]);

  // Compute pull-down & horizontal swipe opacity & transform
  const modalOpacity = Math.max(0.3, 1 - Math.hypot(dragOffsetX, dragOffsetY) / 400);
  const modalTransform = `translate3d(${dragOffsetX}px, ${dragOffsetY}px, 0)`;

  return (
    <div
      className="fixed inset-0 z-[99999] flex h-[100dvh] flex-col overflow-hidden bg-black/95 backdrop-blur-md select-none touch-none animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={`Status updates by ${authorName}`}
      style={{
        opacity: modalOpacity,
        transform: modalTransform,
        transition: (dragOffsetY !== 0 || dragOffsetX !== 0) ? 'none' : 'transform 250ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 250ms ease-out',
        willChange: 'transform, opacity'
      }}
      {...gestureHandlers}
    >
      <div className="relative mx-auto flex h-[100dvh] w-full max-w-md flex-col bg-black overflow-hidden shadow-2xl">
        {/* Top Progress Bar & Header Controls (hidden during long-press) */}
        <div
          className={`absolute top-0 inset-x-0 z-40 flex flex-col transition-opacity duration-200 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-auto ${
            isPressing ? 'opacity-0' : 'opacity-100'
          }`}
          style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
        >
          {/* Animated Progress Bars */}
          <StatusProgressBar
            count={storyCount}
            activeIndex={activeIndex}
            progress={progress}
            isPaused={isPaused || isPressing}
          />

          {/* Author Header */}
          {header ? (
            header
          ) : (
            <div className="flex items-center justify-between px-4 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-white font-bold text-xs ring-1 ring-white/30 overflow-hidden shrink-0">
                  {authorAvatarUrl ? (
                    <img src={authorAvatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span>{(authorName || 'V').charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white leading-tight">
                    {authorName}
                  </p>
                  {timeAgo && (
                    <p className="text-[10px] text-white/70 leading-none mt-0.5">
                      {timeAgo}
                    </p>
                  )}
                </div>
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (onClose) onClose();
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
          )}
        </div>

        {/* Media Viewer Area */}
        <div className="flex-1 w-full h-full relative">
          {children}
        </div>
      </div>
    </div>
  );
});

StatusPlayer.displayName = 'StatusPlayer';
