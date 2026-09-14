import React, { useEffect, useState, useCallback, useRef } from 'react';
import ReactDOM from 'react-dom';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, Play } from 'lucide-react';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { optimizeCloudinaryUrl } from '@/lib/utils';

export interface MediaItem {
  url: string;
  type: 'image' | 'video';
}

interface MediaLightboxProps {
  items: MediaItem[];
  initialIndex?: number;
  onClose: () => void;
}

const MediaLightbox: React.FC<MediaLightboxProps> = ({ items, initialIndex = 0, onClose }) => {
  const [idx, setIdx] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [imageLoading, setImageLoading] = useState(true);
  const viewerRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{ distance: number; zoom: number; x: number; y: number; lastTap: number } | null>(null);

  useOverlayBackNavigation(true, onClose, 'media-lightbox');

  const current = items[idx];

  const reset = () => { setZoom(1); setPan({ x: 0, y: 0 }); };

  const prev = useCallback(() => { reset(); setIdx(i => (i - 1 + items.length) % items.length); setImageLoading(true); }, [items.length]);
  const next = useCallback(() => { reset(); setIdx(i => (i + 1) % items.length); setImageLoading(true); }, [items.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
      if (e.key === '+' || e.key === '=') setZoom(z => Math.min(z + 0.5, 4));
      if (e.key === '-') setZoom(z => Math.max(z - 0.5, 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, prev, next]);

  useEffect(() => { reset(); setIdx(initialIndex); setImageLoading(true); }, [initialIndex]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || current?.type !== 'image') return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom(z => Math.min(Math.max(z - event.deltaY * 0.001, 1), 4));
    };

    viewer.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewer.removeEventListener('wheel', handleWheel);
  }, [current?.type]);

  // Drag pan
  const onMouseDown = (e: React.MouseEvent) => {
    if (zoom > 1) { setIsPanning(true); setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y }); }
  };
  const onMouseMove = (e: React.MouseEvent) => {
    if (isPanning) setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
  };
  const onMouseUp = () => setIsPanning(false);
  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const onTouchStart = (e: React.TouchEvent) => {
    if (current?.type !== 'image') return;
    if (e.touches.length === 2) {
      touchRef.current = {
        distance: getTouchDistance(e.touches),
        zoom,
        x: pan.x,
        y: pan.y,
        lastTap: touchRef.current?.lastTap ?? 0,
      };
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      const lastTap = touchRef.current?.lastTap ?? 0;
      if (now - lastTap < 280) {
        reset();
        setZoom(z => (z > 1 ? 1 : 2));
      }
      touchRef.current = {
        distance: 0,
        zoom,
        x: e.touches[0].clientX - pan.x,
        y: e.touches[0].clientY - pan.y,
        lastTap: now,
      };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (current?.type !== 'image' || !touchRef.current) return;
    e.preventDefault();
    if (e.touches.length === 2 && touchRef.current.distance > 0) {
      const scale = getTouchDistance(e.touches) / touchRef.current.distance;
      setZoom(Math.min(Math.max(touchRef.current.zoom * scale, 1), 4));
      return;
    }
    if (e.touches.length === 1 && zoom > 1) {
      setPan({
        x: e.touches[0].clientX - touchRef.current.x,
        y: e.touches[0].clientY - touchRef.current.y,
      });
    }
  };

  if (typeof document === 'undefined') return null;

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/95 flex flex-col"
      onClick={onClose}
      style={{ touchAction: 'none' }}
    >
      {/* Top bar */}
      <div
        className="flex items-center justify-between px-4 py-3 flex-shrink-0 bg-black/60 backdrop-blur-sm"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-white/60 text-sm">{idx + 1} / {items.length}</span>
        <div className="flex items-center gap-2">
          {current?.type === 'image' && (
            <>
              <button
                onClick={() => setZoom(z => Math.max(z - 0.5, 1))}
                className="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                title="Zoom out"
              >
                <ZoomOut size={18} />
              </button>
              <span className="text-white/50 text-xs w-10 text-center">{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom(z => Math.min(z + 0.5, 4))}
                className="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                title="Zoom in"
              >
                <ZoomIn size={18} />
              </button>
              {zoom > 1 && (
                <button
                  onClick={reset}
                  className="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                  title="Reset zoom"
                >
                  <RotateCcw size={16} />
                </button>
              )}
            </>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            title="Close"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Main viewer */}
      <div
        ref={viewerRef}
        className="min-h-0 flex-1 relative flex items-center justify-center overflow-hidden px-3 py-4 sm:px-6"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onClick={(e) => e.stopPropagation()}
        style={{ cursor: zoom > 1 ? (isPanning ? 'grabbing' : 'grab') : 'default' }}
      >
        {current?.type === 'image' ? (
          <div className="relative">
            {imageLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-lg">
                <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
              </div>
            )}
            <img
              src={optimizeCloudinaryUrl(current.url)}
              alt=""
              draggable={false}
              onLoad={() => setImageLoading(false)}
              onError={() => setImageLoading(false)}
              style={{
                maxWidth: '100%',
                maxHeight: 'calc(100vh - 11rem)',
                objectFit: 'contain',
                transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                transition: isPanning ? 'none' : 'transform 0.15s ease',
                userSelect: 'none',
                opacity: imageLoading ? 0 : 1,
              }}
            />
          </div>
        ) : (
          <video
            src={optimizeCloudinaryUrl(current?.url)}
            controls
            autoPlay
            playsInline
            crossOrigin="anonymous"
            onPlay={(e) => {
              e.currentTarget.muted = false;
              e.currentTarget.volume = 1.0;
            }}
            className="h-full w-full max-h-[calc(100dvh-8rem)] max-w-full rounded-xl object-contain"
          />
        )}

        {/* Nav arrows */}
        {items.length > 1 && (
          <>
            <button
              onClick={prev}
              className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 flex items-center justify-center text-white transition-colors"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              onClick={next}
              className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 flex items-center justify-center text-white transition-colors"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail strip */}
      {items.length > 1 && (
        <div
          className="flex-shrink-0 flex gap-1.5 px-4 py-3 overflow-x-auto bg-black/60 justify-center"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((item, i) => (
            <button
              key={i}
              onClick={() => { reset(); setIdx(i); setImageLoading(true); }}
              className={`flex-shrink-0 w-12 h-12 rounded-lg overflow-hidden border-2 transition-all ${
                i === idx ? 'border-white scale-110' : 'border-white/20 opacity-60 hover:opacity-100'
              }`}
            >
              {item.type === 'image' ? (
                <img src={optimizeCloudinaryUrl(item.url)} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-white/10 flex items-center justify-center">
                  <Play size={14} className="text-white" />
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Large floating close button — always visible, safe zone below header */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="fixed top-16 right-4 sm:top-4 sm:right-4 z-[10000] w-12 h-12 rounded-full bg-black/90 border-2 border-white/30 hover:bg-white/20 hover:border-white/50 flex items-center justify-center text-white shadow-2xl transition-all backdrop-blur-sm"
        style={{ top: 'max(1rem, calc(env(safe-area-inset-top) + 0.5rem))' }}
        title="Close (Esc)"
      >
        <X size={24} />
      </button>
    </div>,
    document.body,
  );
};

export default MediaLightbox;
