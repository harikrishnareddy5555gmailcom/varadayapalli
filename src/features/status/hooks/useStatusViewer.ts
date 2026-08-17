import { useState, useEffect, useCallback, useRef } from 'react';
import { StatusPreloader } from '../services/StatusPreloader';

export interface UseStatusViewerOptions {
  totalItems: number;
  initialIndex?: number;
  durationMs?: number;
  onComplete?: () => void;
  mediaUrls?: (string | null | undefined)[];
  isMediaLoaded?: boolean;
}

export function useStatusViewer({
  totalItems,
  initialIndex = 0,
  durationMs = 5000,
  onComplete,
  mediaUrls = [],
  isMediaLoaded = true
}: UseStatusViewerOptions) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const startTimeRef = useRef<number>(Date.now());
  const elapsedBeforePauseRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);

  // Sync index if initialIndex changes
  useEffect(() => {
    setCurrentIndex(initialIndex);
    setProgress(0);
    elapsedBeforePauseRef.current = 0;
    startTimeRef.current = Date.now();
  }, [initialIndex]);

  // Preload upcoming media URLs
  useEffect(() => {
    if (mediaUrls && mediaUrls.length > 0) {
      const upcoming = mediaUrls.slice(currentIndex + 1, currentIndex + 3);
      StatusPreloader.preload(upcoming);
    }
  }, [currentIndex, mediaUrls]);

  const goToNext = useCallback(() => {
    if (currentIndex < totalItems - 1) {
      setCurrentIndex((prev) => prev + 1);
      setProgress(0);
      elapsedBeforePauseRef.current = 0;
      startTimeRef.current = Date.now();
    } else {
      if (onComplete) onComplete();
    }
  }, [currentIndex, totalItems, onComplete]);

  const goToPrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setProgress(0);
      elapsedBeforePauseRef.current = 0;
      startTimeRef.current = Date.now();
    } else {
      setProgress(0);
      elapsedBeforePauseRef.current = 0;
      startTimeRef.current = Date.now();
    }
  }, [currentIndex]);

  const pause = useCallback(() => {
    setIsPaused(true);
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    const now = Date.now();
    elapsedBeforePauseRef.current += now - startTimeRef.current;
  }, []);

  const resume = useCallback(() => {
    setIsPaused(false);
    startTimeRef.current = Date.now();
  }, []);

  // Timer loop via requestAnimationFrame for smooth 60fps progress updates
  useEffect(() => {
    if (isPaused || !isMediaLoaded || totalItems === 0) return;

    startTimeRef.current = Date.now();

    const tick = () => {
      const now = Date.now();
      const elapsed = elapsedBeforePauseRef.current + (now - startTimeRef.current);
      const currentPct = (elapsed / durationMs) * 100;

      if (currentPct >= 100) {
        setProgress(100);
        goToNext();
      } else {
        setProgress(currentPct);
        animFrameRef.current = requestAnimationFrame(tick);
      }
    };

    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [currentIndex, isPaused, isMediaLoaded, durationMs, totalItems, goToNext]);

  return {
    currentIndex,
    setCurrentIndex,
    progress,
    isPaused,
    goToNext,
    goToPrev,
    pause,
    resume
  };
}
