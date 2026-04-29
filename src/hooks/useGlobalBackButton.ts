import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

type OverlayWindow = Window & {
  __vcOverlayOpen?: boolean;
  __vcOverlayStack?: string[];
};

const getOverlayWindow = () => window as OverlayWindow;

export function useGlobalBackButton() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const handleBackButton = () => {
      const overlayWindow = getOverlayWindow();

      // If there are overlays open, let the browser handle the back navigation
      // The useOverlayBackNavigation hook will handle closing overlays
      if (overlayWindow.__vcOverlayOpen) {
        window.history.back();
        return;
      }

      // If no overlays are open, we need to prevent the app from closing
      // and let the user navigate within the app using browser back
      const currentPath = window.location.pathname;

      // If we're not on the main feed page, let browser handle navigation
      if (currentPath !== '/' && currentPath !== '/feed') {
        window.history.back();
        return;
      }

      // If we're on the main page and no overlays, show exit confirmation
      // For now, we'll just prevent the default behavior
      // In a real app, you might want to show a confirmation dialog
      console.log('Back button pressed on main screen - preventing app close');
    };

    const listener = App.addListener('backButton', handleBackButton);

    return () => {
      listener.then(l => l.remove());
    };
  }, []);
}