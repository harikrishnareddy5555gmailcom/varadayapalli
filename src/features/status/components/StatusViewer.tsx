import React, { useState, useRef, useEffect } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import { releaseVideoElement } from '../services/StatusPreloader';

export interface StatusViewerProps {
  mediaUrl: string | null;
  mediaType: 'image' | 'video' | 'audio' | null;
  content: string | null;
  posterUrl?: string | null;
  background?: string;
  isPaused?: boolean;
  onVideoEnd?: () => void;
  onMediaLoaded?: () => void;
  onProgress?: (progress: number) => void;
}

export const StatusViewer: React.FC<StatusViewerProps> = React.memo(({
  mediaUrl,
  mediaType,
  content,
  posterUrl,
  background = '#128c7e',
  isPaused = false,
  onVideoEnd,
  onMediaLoaded,
  onProgress
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Reset loading & error state when mediaUrl changes
  useEffect(() => {
    setIsLoaded(false);
    setHasError(false);
  }, [mediaUrl]);

  // Sync video pause / play state without unnecessary re-runs
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      if (isPaused && !video.paused) {
        video.pause();
      } else if (!isPaused && video.paused && isLoaded) {
        video.play().catch(() => {});
      }
    }
    const audio = audioRef.current;
    if (audio) {
      if (isPaused && !audio.paused) {
        audio.pause();
      } else if (!isPaused && audio.paused && isLoaded) {
        audio.play().catch(() => {});
      }
    }
  }, [isPaused, isLoaded]);

  // Explicit unmount cleanup to release hardware video decoders and audio streams
  useEffect(() => {
    return () => {
      const currentVideo = videoRef.current;
      const currentAudio = audioRef.current;
      if (currentVideo) {
        releaseVideoElement(currentVideo);
      }
      if (currentAudio) {
        try {
          currentAudio.pause();
          currentAudio.removeAttribute('src');
          currentAudio.src = '';
          currentAudio.load();
        } catch {}
      }
    };
  }, []);

  const handleMediaLoad = () => {
    setIsLoaded(true);
    if (onMediaLoaded) onMediaLoaded();
  };

  const handleMediaError = () => {
    setHasError(true);
    setIsLoaded(true);
  };

  return (
    <div
      className="flex-1 flex items-center justify-center p-4 select-none relative overflow-hidden w-full h-full"
      style={{ background: mediaUrl ? '#000000' : background }}
    >
      {/* 1. Text Status */}
      {!mediaUrl && (
        <div className="z-10 px-6 text-center flex items-center justify-center max-w-lg">
          <p className="text-white text-2xl sm:text-3xl font-extrabold break-words leading-relaxed drop-shadow-md select-none whitespace-pre-wrap">
            {content}
          </p>
        </div>
      )}

      {/* 2. Media Loader Skeleton & Spinner */}
      {mediaUrl && !isLoaded && !hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-20 pointer-events-none">
          <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center animate-pulse mb-3">
            <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
          </div>
          <span className="text-xs font-bold text-white/60 tracking-wider uppercase">Loading Story…</span>
        </div>
      )}

      {/* 3. Media Load Error Fallback */}
      {mediaUrl && hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900 z-20 text-center p-6">
          <AlertCircle className="w-10 h-10 text-red-400 mb-2 animate-bounce" />
          <p className="text-sm font-bold text-white mb-1">Failed to load media</p>
          <p className="text-xs text-white/50">{content || 'Check your internet connection'}</p>
        </div>
      )}

      {/* 4. Image Status with Blur-up Placeholder */}
      {mediaUrl && mediaType === 'image' && (
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          <img
            src={mediaUrl}
            alt=""
            onLoad={handleMediaLoad}
            onError={handleMediaError}
            className={`max-h-full max-w-full object-contain rounded-lg transition-all duration-500 ease-out ${
              isLoaded ? 'opacity-100 scale-100 blur-0' : 'opacity-30 scale-105 blur-lg'
            }`}
            style={{ willChange: 'transform, opacity, filter' }}
            draggable={false}
          />
        </div>
      )}

      {/* 5. Video Status */}
      {mediaUrl && mediaType === 'video' && (
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          {posterUrl && !isLoaded && (
            <img
              src={posterUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-contain filter blur-sm opacity-60 z-0"
            />
          )}
          <video
            ref={videoRef}
            src={mediaUrl}
            crossOrigin="anonymous"
            poster={posterUrl || undefined}
            className={`max-h-full max-w-full object-contain rounded-lg transition-opacity duration-300 relative z-10 ${
              isLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            autoPlay
            playsInline
            preload="auto"
            muted={false}
            onLoadedData={handleMediaLoad}
            onError={handleMediaError}
            onEnded={onVideoEnd}
            onStalled={() => {
              if (videoRef.current && !isPaused && videoRef.current.paused) {
                videoRef.current.play().catch(() => {});
              }
            }}
            onWaiting={() => {
              if (videoRef.current && !isPaused && videoRef.current.paused) {
                videoRef.current.play().catch(() => {});
              }
            }}
            onTimeUpdate={() => {
              if (videoRef.current && Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0 && onProgress) {
                const pct = (videoRef.current.currentTime / videoRef.current.duration) * 100;
                onProgress(pct);
              }
            }}
            style={{ willChange: 'transform, opacity' }}
          />
        </div>
      )}

      {/* 6. Audio Status */}
      {mediaUrl && mediaType === 'audio' && (
        <div className="z-10 flex flex-col items-center justify-center p-6 bg-white/10 rounded-2xl border border-white/20 backdrop-blur-md max-w-xs shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 text-3xl mb-4 shadow-inner animate-pulse">
            🎵
          </div>
          {content && (
            <p className="text-sm font-bold text-white text-center mb-4 line-clamp-3 leading-relaxed">
              {content}
            </p>
          )}
          <audio
            ref={audioRef}
            src={mediaUrl}
            autoPlay
            onCanPlay={handleMediaLoad}
            onError={handleMediaError}
            onEnded={onVideoEnd}
            onTimeUpdate={() => {
              if (audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0 && onProgress) {
                const pct = (audioRef.current.currentTime / audioRef.current.duration) * 100;
                onProgress(pct);
              }
            }}
            className="w-full"
          />
        </div>
      )}
    </div>
  );
});

StatusViewer.displayName = 'StatusViewer';

