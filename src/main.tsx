import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { UploadProvider } from "@/contexts/UploadContext";

import { initConsoleSecurity } from "@/lib/securitySanitizer";

// Initialize global console and network error redaction as the very first step
initConsoleSecurity();


createRoot(document.getElementById("root")!).render(
  <UploadProvider>
    <App />
  </UploadProvider>
);
