import React from "react";
import { Capacitor } from "@capacitor/core";

type OverlayWindow = Window & {
  __vcOverlayOpen?: boolean;
  __vcOverlayStack?: string[];
};

const getOverlayWindow = () => window as OverlayWindow;

const syncOverlayFlag = (overlayWindow: OverlayWindow) => {
  overlayWindow.__vcOverlayOpen = (overlayWindow.__vcOverlayStack?.length ?? 0) > 0;
};

const removeOverlayToken = (overlayWindow: OverlayWindow, token: string) => {
  const stack = overlayWindow.__vcOverlayStack ?? [];
  overlayWindow.__vcOverlayStack = stack.filter((entry) => entry !== token);
  syncOverlayFlag(overlayWindow);
};

export function useOverlayBackNavigation(
  isOpen: boolean,
  onClose: () => void,
  overlayKey: string,
) {
  const onCloseRef = React.useRef(onClose);

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  React.useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;

    const isStandalone = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
    const shouldGuardBackNavigation = Capacitor.isNativePlatform() || isStandalone;

    if (!shouldGuardBackNavigation) return;

    const overlayWindow = getOverlayWindow();
    const token = `${overlayKey}:${Date.now()}:${Math.random().toString(36).slice(2)}`;

    overlayWindow.__vcOverlayStack = [...(overlayWindow.__vcOverlayStack ?? []), token];
    syncOverlayFlag(overlayWindow);
    window.history.pushState(
      { ...(window.history.state ?? {}), __vcOverlayToken: token },
      "",
      window.location.href,
    );

    const handlePopState = () => {
      const stack = overlayWindow.__vcOverlayStack ?? [];
      if (stack[stack.length - 1] !== token) return;

      removeOverlayToken(overlayWindow, token);
      onCloseRef.current();
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      removeOverlayToken(overlayWindow, token);
    };
  }, [isOpen, overlayKey]);
}
