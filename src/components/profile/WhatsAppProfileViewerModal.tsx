import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { ArrowLeft, Pencil, Share2, Trash2, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { optimizeCloudinaryUrl } from '@/lib/utils';
import { toast } from 'sonner';

interface WhatsAppProfileViewerModalProps {
  avatarUrl: string;
  fullName: string;
  onClose: () => void;
  onEditPhoto?: () => void;
  onDeletePhoto?: () => void;
  canEdit?: boolean;
}

export const WhatsAppProfileViewerModal: React.FC<WhatsAppProfileViewerModalProps> = ({
  avatarUrl,
  fullName,
  onClose,
  onEditPhoto,
  onDeletePhoto,
  canEdit = true,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [imageLoading, setImageLoading] = useState(true);

  const viewerRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{
    distance: number;
    zoom: number;
    x: number;
    y: number;
    lastTap: number;
  } | null>(null);

  useOverlayBackNavigation(true, onClose, 'whatsapp-profile-viewer');

  const reset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom(z => Math.min(z + 0.5, 4));
      if (e.key === '-') setZoom(z => Math.max(z - 0.5, 1));
      if (e.key === '0') reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, reset]);

  // Touch handlers: pinch-to-zoom, pan, double-tap
  const getTouchDistance = (touches: React.TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const onTouchStart = (e: React.TouchEvent) => {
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
        // Double tap toggle
        if (zoom > 1) {
          reset();
        } else {
          setZoom(2.5);
        }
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
    if (!touchRef.current) return;
    if (e.touches.length === 2 && touchRef.current.distance > 0) {
      e.preventDefault();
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

  // Mouse handlers for desktop pan
  const onMouseDown = (e: React.MouseEvent) => {
    if (zoom <= 1) return;
    e.preventDefault();
    setIsPanning(true);
    touchRef.current = {
      distance: 0,
      zoom,
      x: e.clientX - pan.x,
      y: e.clientY - pan.y,
      lastTap: 0,
    };
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!isPanning || !touchRef.current || zoom <= 1) return;
    setPan({
      x: e.clientX - touchRef.current.x,
      y: e.clientY - touchRef.current.y,
    });
  };

  const onMouseUp = () => {
    setIsPanning(false);
  };

  // Share profile photo
  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${fullName}'s Profile Photo`,
          url: avatarUrl,
        });
      } else {
        // Fallback: Copy link or download
        await navigator.clipboard.writeText(avatarUrl);
        toast.success('Photo link copied to clipboard');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        toast.info('Could not share photo');
      }
    }
  };

  const displayUrl = optimizeCloudinaryUrl(avatarUrl) || avatarUrl;

  if (typeof document === 'undefined') return null;

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 z-[10020] bg-black flex flex-col select-none overflow-hidden"
      style={{ touchAction: 'none' }}
    >
      {/* WhatsApp Header Bar */}
      <div
        className="flex items-center justify-between px-3 sm:px-5 py-3 bg-black/75 backdrop-blur-md border-b border-white/10 z-20"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors flex-shrink-0"
            aria-label="Back"
          >
            <ArrowLeft size={22} />
          </button>
          <div className="truncate">
            <h3 className="font-medium text-base sm:text-lg text-white truncate">
              {fullName || 'Profile photo'}
            </h3>
          </div>
        </div>

        {/* WhatsApp Top-Right Actions: Edit, Share, Delete */}
        <div className="flex items-center gap-1 sm:gap-2">
          {canEdit && onEditPhoto && (
            <button
              type="button"
              onClick={onEditPhoto}
              className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors"
              title="Edit photo"
              aria-label="Edit photo"
            >
              <Pencil size={19} />
            </button>
          )}

          <button
            type="button"
            onClick={handleShare}
            className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors"
            title="Share photo"
            aria-label="Share photo"
          >
            <Share2 size={19} />
          </button>

          {canEdit && onDeletePhoto && (
            <button
              type="button"
              onClick={onDeletePhoto}
              className="p-2 rounded-full hover:bg-red-500/20 text-white/80 hover:text-red-400 transition-colors"
              title="Delete photo"
              aria-label="Delete photo"
            >
              <Trash2 size={19} />
            </button>
          )}
        </div>
      </div>

      {/* Main Image Stage */}
      <div
        ref={viewerRef}
        className="flex-1 relative flex items-center justify-center overflow-hidden bg-black p-2 sm:p-6"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        style={{ cursor: zoom > 1 ? (isPanning ? 'grabbing' : 'grab') : 'default' }}
      >
        {imageLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 z-10">
            <div className="w-10 h-10 border-2 border-white/20 border-t-[#25d366] rounded-full animate-spin" />
          </div>
        )}

        <img
          src={displayUrl}
          alt={fullName}
          draggable={false}
          onLoad={() => setImageLoading(false)}
          onError={() => setImageLoading(false)}
          className="max-h-[85vh] max-w-[95vw] object-contain transition-transform duration-100 ease-out"
          style={{
            transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
            opacity: imageLoading ? 0 : 1,
            userSelect: 'none',
          }}
        />
      </div>

      {/* WhatsApp Bottom Control Bar */}
      <div
        className="flex items-center justify-between px-6 py-3 bg-black/75 backdrop-blur-md border-t border-white/10 z-20"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <span className="text-xs text-white/50">
          Double-tap or pinch to zoom
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(z - 0.5, 1))}
            className="p-1.5 text-white/70 hover:text-white rounded hover:bg-white/10 transition-colors"
            title="Zoom out"
          >
            <ZoomOut size={18} />
          </button>
          <span className="text-white/60 text-xs w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(z + 0.5, 4))}
            className="p-1.5 text-white/70 hover:text-white rounded hover:bg-white/10 transition-colors"
            title="Zoom in"
          >
            <ZoomIn size={18} />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              onClick={reset}
              className="p-1.5 text-white/70 hover:text-white rounded hover:bg-white/10 transition-colors ml-1"
              title="Reset zoom"
            >
              <RotateCcw size={16} />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
