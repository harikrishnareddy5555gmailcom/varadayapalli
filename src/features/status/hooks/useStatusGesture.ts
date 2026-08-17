import { useState, useRef, useCallback, useEffect } from 'react';

export interface UseStatusGestureOptions {
  onTapLeft?: () => void;
  onTapRight?: () => void;
  onLongPressStart?: () => void;
  onLongPressEnd?: () => void;
  onSwipeDown?: () => void;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
}

export function useStatusGesture({
  onTapLeft,
  onTapRight,
  onLongPressStart,
  onLongPressEnd,
  onSwipeDown,
  onSwipeLeft,
  onSwipeRight
}: UseStatusGestureOptions = {}) {
  const [isPressing, setIsPressing] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  // Using a unified startPos ref that includes pointerType for threshold logic
  const startPos = useRef<{ x: number; y: number; time: number; pointerType: string } | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const isLongPressActive = useRef(false);
  const isDragging = useRef(false);

  // Keyboard navigation: Arrow keys, Space, Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        if (onTapRight) onTapRight();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (onTapLeft) onTapLeft();
      } else if (e.key === 'ArrowDown' || e.key === 'Escape') {
        e.preventDefault();
        if (onSwipeDown) onSwipeDown();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onTapLeft, onTapRight, onSwipeDown]);

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  // Pointer Events — unifies touch + mouse + stylus into one handler path.
  // setPointerCapture() is the critical fix for desktop: without it, moving the
  // mouse quickly outside the element cancels the drag (onPointerUp never fires).
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}

    startPos.current = { x: e.clientX, y: e.clientY, time: Date.now(), pointerType: e.pointerType };
    isLongPressActive.current = false;
    isDragging.current = false;
    setDragOffsetY(0);
    setDragOffsetX(0);

    longPressTimer.current = window.setTimeout(() => {
      isLongPressActive.current = true;
      setIsPressing(true);
      if (onLongPressStart) onLongPressStart();
    }, 250);
  }, [onLongPressStart]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!startPos.current) return;

    const deltaX = e.clientX - startPos.current.x;
    const deltaY = e.clientY - startPos.current.y;
    const dist = Math.hypot(deltaX, deltaY);

    if (dist > 10) {
      isDragging.current = true;
      cancelLongPress();
    }

    if (deltaY > 0) setDragOffsetY(deltaY);
    setDragOffsetX(deltaX);
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    cancelLongPress();
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}

    if (isLongPressActive.current) {
      isLongPressActive.current = false;
      setIsPressing(false);
      if (onLongPressEnd) onLongPressEnd();
      startPos.current = null;
      setDragOffsetY(0);
      setDragOffsetX(0);
      return;
    }

    if (!startPos.current) return;

    const deltaX = e.clientX - startPos.current.x;
    const deltaY = e.clientY - startPos.current.y;
    const duration = Date.now() - startPos.current.time;
    const isMouse = startPos.current.pointerType === 'mouse';
    // Mouse clicks are precise → tighter 8px tap threshold vs 15px for touch
    const tapThreshold = isMouse ? 8 : 15;

    startPos.current = null;
    setDragOffsetY(0);
    setDragOffsetX(0);

    // Swipe down → close
    if (deltaY > 80 && Math.abs(deltaY) > Math.abs(deltaX)) {
      if (onSwipeDown) onSwipeDown();
      return;
    }

    // Horizontal swipe → prev/next author
    if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0 && onSwipeLeft) onSwipeLeft();
      else if (deltaX > 0 && onSwipeRight) onSwipeRight();
      return;
    }

    // Tap → prev/next story
    if (duration < 300 && Math.abs(deltaX) < tapThreshold && Math.abs(deltaY) < tapThreshold) {
      const screenWidth = typeof window !== 'undefined' ? window.innerWidth : 400;
      if (e.clientX < screenWidth * 0.35) {
        if (onTapLeft) onTapLeft();
      } else {
        if (onTapRight) onTapRight();
      }
    }
  }, [onTapLeft, onTapRight, onLongPressEnd, onSwipeDown, onSwipeLeft, onSwipeRight]);

  // pointercancel fires when browser takes over (e.g. system gesture, scroll)
  const handlePointerCancel = useCallback(() => {
    cancelLongPress();
    isLongPressActive.current = false;
    isDragging.current = false;
    setIsPressing(false);
    startPos.current = null;
    setDragOffsetY(0);
    setDragOffsetX(0);
    if (onLongPressEnd) onLongPressEnd();
  }, [onLongPressEnd]);

  // Wheel: horizontal for prev/next, vertical scroll down for close
  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (Math.abs(e.deltaX) > 40) {
      if (e.deltaX > 0 && onSwipeLeft) onSwipeLeft();
      else if (e.deltaX < 0 && onSwipeRight) onSwipeRight();
    } else if (e.deltaY > 60) {
      if (onSwipeDown) onSwipeDown();
    }
  }, [onSwipeLeft, onSwipeRight, onSwipeDown]);

  return {
    isPressing,
    dragOffsetY,
    dragOffsetX,
    gestureHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onWheel: handleWheel,
    }
  };
}
