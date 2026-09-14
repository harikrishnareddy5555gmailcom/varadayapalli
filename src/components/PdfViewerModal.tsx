import React, { useState, useEffect, useRef } from 'react';
import {
  X, ZoomIn, ZoomOut, RotateCw, Maximize2, Minimize2,
  Download, FileText, Loader2, ExternalLink, RefreshCw, AlertCircle
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';

interface PdfViewerModalProps {
  url: string | null;
  fileName?: string;
  fileSize?: number;
  isOpen: boolean;
  onClose: () => void;
  onDownload?: () => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  url,
  fileName = 'Document.pdf',
  fileSize,
  isOpen,
  onClose,
  onDownload,
}) => {
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [useGoogleFallback, setUseGoogleFallback] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useOverlayBackNavigation(isOpen, onClose, 'pdf-viewer');

  const isBlobOrDataUrl = Boolean(url && (url.startsWith('blob:') || url.startsWith('data:')));

  useEffect(() => {
    if (isOpen) {
      setZoom(100);
      setRotation(0);
      setIsLoading(true);
      setHasError(false);
      setUseGoogleFallback(false);
    }
  }, [isOpen, url]);

  if (!isOpen || !url) return null;

  const handleZoomIn = () => setZoom((prev) => Math.min(prev + 25, 250));
  const handleZoomOut = () => setZoom((prev) => Math.max(prev - 25, 75));
  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => !prev);
  };

  const handleDirectDownload = () => {
    if (onDownload) {
      onDownload();
    } else if (url) {
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  // Google Docs Viewer URL only for public http/https URLs (prevents 400 errors on local blobs)
  const isPublicUrl = Boolean(url && (url.startsWith('http://') || url.startsWith('https://')));
  const googleViewerUrl = isPublicUrl
    ? `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`
    : url;

  const currentViewerUrl = useGoogleFallback && isPublicUrl ? googleViewerUrl : url;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        style={
          isFullscreen
            ? {
                position: 'fixed',
                top: 0,
                left: 0,
                transform: 'none',
                width: '100vw',
                height: '100vh',
                maxWidth: '100vw',
                maxHeight: '100vh',
                borderRadius: 0,
                margin: 0,
                zIndex: 99999,
              }
            : undefined
        }
        className={cn(
          "flex flex-col p-0 gap-0 overflow-hidden bg-slate-950 text-slate-100 border-slate-800 transition-all duration-200 select-none",
          !isFullscreen && "max-w-6xl w-[95vw] h-[90vh] sm:rounded-2xl"
        )}
      >
        {/* Sleek Dark Header */}
        <DialogHeader className="flex flex-row items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-slate-900/95 backdrop-blur-md space-y-0 flex-shrink-0 z-20">
          <div className="flex items-center gap-3 min-w-0 pr-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/15 text-red-400 border border-red-500/20 flex-shrink-0 shadow-sm">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm font-bold text-slate-100 truncate leading-tight">
                {fileName}
              </DialogTitle>
              <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                {fileSize && <span>{(fileSize / 1024 / 1024).toFixed(2)} MB</span>}
                {fileSize && <span>•</span>}
                <span className="font-semibold text-emerald-400">PDF Document</span>
              </div>
            </div>
          </div>

          {/* Header Controls */}
          <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
            {/* Zoom Controls */}
            <div className="flex items-center bg-slate-800/80 border border-slate-700/60 rounded-lg p-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-700/60 rounded"
                onClick={handleZoomOut}
                disabled={zoom <= 75}
                title="Zoom Out"
              >
                <ZoomOut size={14} />
              </Button>
              <span className="text-[11px] font-mono font-medium px-2 text-slate-300 min-w-[42px] text-center">
                {zoom}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-700/60 rounded"
                onClick={handleZoomIn}
                disabled={zoom >= 250}
                title="Zoom In"
              >
                <ZoomIn size={14} />
              </Button>
            </div>

            {/* Rotate Button */}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg hidden sm:inline-flex"
              onClick={handleRotate}
              title="Rotate 90°"
            >
              <RotateCw size={15} />
            </Button>

            {/* Fullscreen Toggle */}
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "h-8 w-8 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg",
                isFullscreen && "bg-slate-800 text-white"
              )}
              onClick={toggleFullscreen}
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </Button>

            {/* Download Button */}
            <Button
              variant="secondary"
              size="sm"
              className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs gap-1.5 px-3 border-0 shadow-sm"
              onClick={handleDirectDownload}
              title="Download PDF File"
            >
              <Download size={14} />
              <span className="hidden sm:inline">Download</span>
            </Button>

            {/* Close Button */}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"
              onClick={onClose}
            >
              <X size={18} />
            </Button>
          </div>
        </DialogHeader>

        {/* Viewer Viewport Area */}
        <div
          ref={containerRef}
          className="relative flex-1 w-full bg-slate-950 overflow-auto flex flex-col items-center justify-start p-2 sm:p-4"
        >
          {/* Loading Indicator */}
          {isLoading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-sm gap-3">
              <Loader2 size={36} className="animate-spin text-emerald-500" />
              <p className="text-sm font-medium text-slate-300 animate-pulse">Loading PDF Document...</p>
            </div>
          )}

          {/* Error / Fallback Card */}
          {hasError ? (
            <div className="my-auto flex flex-col items-center justify-center p-8 text-center max-w-md gap-4 bg-slate-900/90 rounded-2xl border border-slate-800 shadow-2xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-500/20">
                <AlertCircle size={28} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Unable to View Inline</h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Your browser restricts embedding this document format directly. You can open it directly or download the PDF.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                {isPublicUrl && !useGoogleFallback && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-slate-700 text-slate-200 hover:bg-slate-800 text-xs"
                    onClick={() => {
                      setHasError(false);
                      setIsLoading(true);
                      setUseGoogleFallback(true);
                    }}
                  >
                    <RefreshCw size={14} className="mr-1.5" />
                    Try Cloud Reader
                  </Button>
                )}
                <Button
                  variant="default"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  onClick={() => window.open(url, '_blank')}
                >
                  <ExternalLink size={14} className="mr-1.5" />
                  Open in Browser
                </Button>
              </div>
            </div>
          ) : (
            <div
              className="w-full flex-1 flex justify-center items-start transition-all duration-200"
              style={{
                width: `${zoom}%`,
                minHeight: '100%',
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
                transformOrigin: 'top center',
              }}
            >
              <iframe
                title={fileName}
                src={currentViewerUrl}
                className="w-full h-full min-h-[75vh] border-0 bg-slate-900 rounded-xl shadow-2xl"
                onLoad={() => setIsLoading(false)}
                onError={() => {
                  setIsLoading(false);
                  setHasError(true);
                }}
              />
            </div>
          )}
        </div>

        {/* Footer Bar */}
        <div className="px-4 py-2 bg-slate-900/90 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 select-none flex-shrink-0 z-20">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-medium text-slate-300">Interactive PDF Viewer</span>
          </div>
          {isPublicUrl && (
            <div className="flex items-center gap-3">
              {!useGoogleFallback ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    setUseGoogleFallback(true);
                  }}
                  className="hover:text-emerald-400 underline decoration-slate-600 transition-colors"
                >
                  Switch to Cloud Reader
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    setUseGoogleFallback(false);
                  }}
                  className="hover:text-emerald-400 underline decoration-slate-600 transition-colors"
                >
                  Switch to Direct Viewer
                </button>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PdfViewerModal;
