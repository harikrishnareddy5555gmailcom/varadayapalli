import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { UploadProvider } from "@/contexts/UploadContext";

createRoot(document.getElementById("root")!).render(
  <UploadProvider>
    <App />
  </UploadProvider>
);