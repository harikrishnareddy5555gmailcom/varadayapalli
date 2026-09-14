/**
 * Universal Media Engine (VME) - Typed Opaque Frame Handles
 * Type-safe platform handle abstractions separating media metadata from underlying native buffers.
 */

export interface WebCodecsFrameHandle {
  readonly kind: 'webcodecs';
  readonly internalRef: unknown; // Opaque reference to native VideoFrame
}

export interface WasmBufferHandle {
  readonly kind: 'wasm_buffer';
  readonly memoryPtr: number;
  readonly byteLength: number;
  readonly stride: number;
}

export interface AndroidSurfaceHandle {
  readonly kind: 'android_surface';
  readonly textureId: number;
  readonly transformMatrix: Float32Array;
}

export interface ApplePixelBufferHandle {
  readonly kind: 'apple_pixel_buffer';
  readonly cvPixelBufferId: number;
}

export interface CpuMemoryHandle {
  readonly kind: 'cpu_memory';
  readonly buffer: Uint8Array;
  readonly bytesPerRow: number;
}

export type VmeFrameHandle =
  | WebCodecsFrameHandle
  | WasmBufferHandle
  | AndroidSurfaceHandle
  | ApplePixelBufferHandle
  | CpuMemoryHandle;
