/// <reference types="vite/client" />
/// <reference types="vitest/globals" />

declare module "@/services/storageService" {
  export function uploadFile(
    file: File,
    onProgress?: (percent: number, speedInfo?: any) => void,
    signal?: AbortSignal,
    startBytes?: number,
    uploadId?: string,
    diagnosticRunId?: string
  ): Promise<string>;
}
