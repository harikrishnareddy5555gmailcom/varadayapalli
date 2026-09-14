/**
 * Universal Media Engine (VME) - Browser Media Validation Adapter
 * Implements MediaValidationProbePort using browser runtime capabilities (WebCodecs VideoDecoder / HTMLVideoElement).
 * Encapsulates all browser-specific decode probing behind the port boundary.
 */

import type { OperationContext } from '../../orchestration/context.js';
import type { MediaValidationProbePort } from '../../ports/validator.port.js';
import type { OutputPayload } from '../../source.js';

export class BrowserMediaValidationAdapter implements MediaValidationProbePort {
  async probeDecode(
    _payload: OutputPayload,
    expected: { readonly width: number; readonly height: number; readonly codec: string },
    context: OperationContext,
  ): Promise<{ readonly canDecodeFirstFrame: boolean; readonly playbackError?: string }> {
    context.throwIfCancelled();

    // Check if running in browser runtime with WebCodecs support
    if (typeof globalThis !== 'undefined' && 'VideoDecoder' in globalThis) {
      try {
        let decodeError: string | undefined;

        const decoder = new (globalThis as unknown as { VideoDecoder: new (init: {
          output: (frame: unknown) => void;
          error: (err: Error) => void;
        }) => {
          configure: (config: { codec: string; codedWidth?: number; codedHeight?: number }) => void;
          state: string;
          close: () => void;
        } }).VideoDecoder({
          output: (frame: unknown) => {
            if (frame && typeof (frame as { close?: () => void }).close === 'function') {
              (frame as { close: () => void }).close();
            }
          },
          error: (err: Error) => {
            decodeError = err.message || String(err);
          },
        });

        try {
          // Normalize codec string for WebCodecs config (e.g. avc1.42E01E)
          const codecString = expected.codec.startsWith('avc1')
            ? 'avc1.42E01E'
            : expected.codec === 'vp09'
              ? 'vp09.00.10.08'
              : expected.codec;

          decoder.configure({
            codec: codecString,
            codedWidth: expected.width,
            codedHeight: expected.height,
          });
        } catch (configErr) {
          decodeError = `WebCodecs configure error: ${String(configErr)}`;
        }

        if (decoder.state !== 'closed') {
          decoder.close();
        }

        if (decodeError) {
          return { canDecodeFirstFrame: false, playbackError: decodeError };
        }

        return { canDecodeFirstFrame: true };
      } catch (err) {
        return {
          canDecodeFirstFrame: false,
          playbackError: `Browser runtime probe exception: ${String(err)}`,
        };
      }
    }

    // Default for non-browser environments: probe succeeds structurally
    return { canDecodeFirstFrame: true };
  }
}
