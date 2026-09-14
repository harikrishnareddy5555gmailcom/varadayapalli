import React, { useState, useRef, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { X, RotateCw, ZoomIn, ZoomOut, Check, RotateCcw } from 'lucide-react';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';

interface WhatsAppAvatarEditorModalProps {
  imageSrc: string;
  onCancel: () => void;
  onDone: (croppedFile: File) => Promise<void> | void;
  saving?: boolean;
}

export const WhatsAppAvatarEditorModal: React.FC<WhatsAppAvatarEditorModalProps> = ({
  imageSrc,
  onCancel,
  onDone,
  saving = false,
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imgNaturalSize, setImgNaturalSize] = useState({ width: 0, height: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const touchStateRef = useRef<{
    initialDistance: number;
    initialZoom: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  useOverlayBackNavigation(true, onCancel, 'whatsapp-avatar-editor');

  // Load image dimensions
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageSrc;
    img.onload = () => {
      setImgNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
      setImageLoaded(true);
      setPan({ x: 0, y: 0 });
      setZoom(1);
      setRotation(0);
    };
  }, [imageSrc]);

  const handleRotate = () => {
    setRotation(r => (r + 90) % 360);
    setPan({ x: 0, y: 0 }); // Center on rotate
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  };

  // Mouse handlers for panning
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch handlers for panning and pinch-to-zoom
  const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      touchStateRef.current = {
        initialDistance: getTouchDistance(e.touches[0], e.touches[1]),
        initialZoom: zoom,
        startX: 0,
        startY: 0,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      setIsDragging(true);
    } else if (e.touches.length === 1) {
      touchStateRef.current = {
        initialDistance: 0,
        initialZoom: zoom,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      setIsDragging(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStateRef.current) return;

    if (e.touches.length === 2 && touchStateRef.current.initialDistance > 0) {
      // Pinch to zoom
      const currentDist = getTouchDistance(e.touches[0], e.touches[1]);
      const scale = currentDist / touchStateRef.current.initialDistance;
      const newZoom = Math.min(Math.max(touchStateRef.current.initialZoom * scale, 1), 3);
      setZoom(newZoom);
    } else if (e.touches.length === 1) {
      // Pan
      const dx = e.touches[0].clientX - touchStateRef.current.startX;
      const dy = e.touches[0].clientY - touchStateRef.current.startY;
      setPan({
        x: touchStateRef.current.startPanX + dx,
        y: touchStateRef.current.startPanY + dy,
      });
    }
  };

  const handleTouchEnd = () => {
    touchStateRef.current = null;
    setIsDragging(false);
  };

  // Crop & Export function: renders to 1024x1024 canvas with bicubic smoothing
  const handleExportCropped = useCallback(async () => {
    if (!imgRef.current || !containerRef.current || !imageLoaded) return;

    const img = imgRef.current;
    const cropSize = 1024; // High-resolution crisp avatar
    const canvas = document.createElement('canvas');
    canvas.width = cropSize;
    canvas.height = cropSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Enable high-quality smoothing to eliminate dots and pixelation
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // The circular aperture diameter in the viewport is 280px (on mobile) or 320px (on desktop)
    const apertureSize = Math.min(window.innerWidth - 64, 300);

    // Scaling ratio from viewport crop aperture to export canvas
    const exportScale = cropSize / apertureSize;

    // Fill background with clean black
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cropSize, cropSize);

    // Compute transformation matrix
    ctx.save();
    // Move origin to center of canvas
    ctx.translate(cropSize / 2, cropSize / 2);

    // Apply rotation
    ctx.rotate((rotation * Math.PI) / 180);

    // Apply pan & zoom relative to export scale
    const isSideways = rotation === 90 || rotation === 270;
    const displayAspect = imgNaturalSize.width / imgNaturalSize.height;

    // Determine how the image fits inside apertureSize at zoom = 1
    let baseDisplayW: number;
    let baseDisplayH: number;

    if (displayAspect >= 1) {
      // Landscape or square: fit height to aperture
      baseDisplayH = apertureSize;
      baseDisplayW = apertureSize * displayAspect;
    } else {
      // Portrait: fit width to aperture
      baseDisplayW = apertureSize;
      baseDisplayH = apertureSize / displayAspect;
    }

    const scaledW = baseDisplayW * zoom * exportScale;
    const scaledH = baseDisplayH * zoom * exportScale;

    // If rotated sideways, swap pan coordinates to match visual drag
    let adjustedPanX = pan.x * exportScale;
    let adjustedPanY = pan.y * exportScale;
    if (rotation === 90) {
      const temp = adjustedPanX;
      adjustedPanX = adjustedPanY;
      adjustedPanY = -temp;
    } else if (rotation === 180) {
      adjustedPanX = -adjustedPanX;
      adjustedPanY = -adjustedPanY;
    } else if (rotation === 270) {
      const temp = adjustedPanX;
      adjustedPanX = -adjustedPanY;
      adjustedPanY = temp;
    }

    ctx.drawImage(
      img,
      -scaledW / 2 + adjustedPanX,
      -scaledH / 2 + adjustedPanY,
      scaledW,
      scaledH
    );

    ctx.restore();

    // Convert canvas to pristine JPEG Blob at 92% quality (no dots, ~300KB)
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `avatar_${Date.now()}.jpg`, { type: 'image/jpeg' });
        onDone(file);
      },
      'image/jpeg',
      0.92
    );
  }, [imageLoaded, imgNaturalSize, onDone, pan, rotation, zoom]);

  const apertureDiameter = typeof window !== 'undefined' ? Math.min(window.innerWidth - 64, 300) : 300;

  if (typeof document === 'undefined') return null;

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 z-[10050] bg-[#0b141a] text-white flex flex-col select-none overflow-hidden"
      style={{ touchAction: 'none' }}
    >
      {/* Top Header */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-[#111b21]/90 backdrop-blur-md border-b border-white/10 z-20"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors"
            aria-label="Cancel edit"
          >
            <X size={20} />
          </button>
          <span className="font-semibold text-lg text-white">Edit photo</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            disabled={saving}
            className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
            title="Reset adjustments"
          >
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            onClick={handleRotate}
            disabled={saving}
            className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
            title="Rotate 90 degrees"
          >
            <RotateCw size={18} />
          </button>
        </div>
      </div>

      {/* Main Interactive Crop Workspace */}
      <div
        ref={containerRef}
        className="flex-1 relative flex items-center justify-center overflow-hidden bg-black"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      >
        {/* Loaded Image with Transformations */}
        {imageLoaded && (
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Crop target"
            draggable={false}
            className="pointer-events-none max-w-none transition-transform duration-75 ease-out"
            style={{
              width: imgNaturalSize.width >= imgNaturalSize.height ? `${apertureDiameter * (imgNaturalSize.width / imgNaturalSize.height)}px` : `${apertureDiameter}px`,
              height: imgNaturalSize.width < imgNaturalSize.height ? `${apertureDiameter / (imgNaturalSize.width / imgNaturalSize.height)}px` : `${apertureDiameter}px`,
              transform: `translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          />
        )}

        {/* WhatsApp Signature Circular Mask & Overlay */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          {/* Mask container */}
          <div
            className="relative rounded-full shadow-[0_0_0_9999px_rgba(11,20,26,0.85)] border-2 border-white/60"
            style={{
              width: `${apertureDiameter}px`,
              height: `${apertureDiameter}px`,
            }}
          >
            {/* Rule-of-thirds grid lines (appear when user drags or zooms, like WhatsApp) */}
            <div
              className={`absolute inset-0 rounded-full transition-opacity duration-200 pointer-events-none ${
                isDragging ? 'opacity-40' : 'opacity-15'
              }`}
            >
              <div className="absolute inset-x-0 top-1/3 border-t border-white" />
              <div className="absolute inset-x-0 top-2/3 border-t border-white" />
              <div className="absolute inset-y-0 left-1/3 border-l border-white" />
              <div className="absolute inset-y-0 left-2/3 border-l border-white" />
            </div>
          </div>
        </div>

        {/* Floating guidance helper */}
        <div className="absolute bottom-4 inset-x-0 text-center pointer-events-none">
          <span className="text-xs text-white/50 bg-black/60 px-3 py-1 rounded-full backdrop-blur-sm">
            Drag to reposition • Pinch or slide to zoom
          </span>
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div
        className="bg-[#111b21] border-t border-white/10 px-6 py-4 space-y-4 z-20"
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      >
        {/* Zoom Slider Control */}
        <div className="flex items-center gap-3 max-w-sm mx-auto">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(z - 0.2, 1))}
            className="text-white/60 hover:text-white p-1 rounded transition-colors"
            title="Zoom out"
          >
            <ZoomOut size={18} />
          </button>
          <input
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            onChange={(e) => setZoom(parseFloat(e.target.value))}
            className="flex-1 accent-[#25d366] h-1.5 bg-white/20 rounded-lg cursor-pointer"
          />
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(z + 0.2, 3))}
            className="text-white/60 hover:text-white p-1 rounded transition-colors"
            title="Zoom in"
          >
            <ZoomIn size={18} />
          </button>
        </div>

        {/* Action Buttons: Cancel and Done */}
        <div className="flex items-center justify-between max-w-md mx-auto pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="px-5 py-2.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 font-medium text-sm transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExportCropped}
            disabled={saving || !imageLoaded}
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#25d366] hover:bg-[#20bd5a] text-black font-semibold text-sm transition-all shadow-lg active:scale-95 disabled:opacity-50"
          >
            {saving ? (
              <>
                <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                <span>Saving…</span>
              </>
            ) : (
              <>
                <Check size={16} strokeWidth={2.5} />
                <span>Done</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
