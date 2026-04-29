/// <reference types="vite/client" />

declare module "@/services/storageService" {
  export function uploadFile(
    file: File,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
  ): Promise<string>;
}
