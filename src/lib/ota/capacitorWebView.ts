import { registerPlugin } from '@capacitor/core';

export interface CapacitorWebViewPlugin {
  /**
   * Sets the local asset root base path for the WebView at runtime.
   * If an empty string is provided, Capacitor resets to embedded APK assets.
   */
  setServerBasePath(options: { path: string }): Promise<void>;

  /**
   * Sets the server asset path for loading embedded assets (e.g., 'public').
   */
  setServerAssetPath(options: { path: string }): Promise<void>;

  /**
   * Retrieves the currently configured server base path.
   */
  getServerBasePath(): Promise<{ path: string }>;

  /**
   * Persists the current server base path into Android SharedPreferences
   * so that future cold starts automatically load the active OTA bundle.
   */
  persistServerBasePath(): Promise<void>;
}

export const CapacitorWebView: CapacitorWebViewPlugin =
  (Capacitor.Plugins?.WebView as CapacitorWebViewPlugin) ||
  registerPlugin<CapacitorWebViewPlugin>('WebView');
