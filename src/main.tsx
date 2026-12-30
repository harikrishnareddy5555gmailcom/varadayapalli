import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { UploadProvider } from "@/contexts/UploadContext";

import { initConsoleSecurity } from "@/lib/securitySanitizer";
import { Capacitor } from "@capacitor/core";

// Initialize global console and network error redaction as the very first step
initConsoleSecurity();

// Register lightweight asset & image Service Worker on Web/PWA only (native app assets are local)
if (
  import.meta.env.PROD &&
  !Capacitor.isNativePlatform() &&
  typeof window !== "undefined" &&
  "serviceWorker" in navigator
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal if SW is blocked or unavailable
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <UploadProvider>
    <App />
  </UploadProvider>
);
