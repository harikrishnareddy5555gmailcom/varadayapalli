/**
 * Universal Media Engine (VME) - PlaybackMediaSource Contract (V2.1)
 * Framework-independent descriptor representing media sources for playback.
 * Supports Local File/Blob, VME MediaArtifacts, Direct URLs, and Future Streaming Seams.
 * Clean of any DOM/Browser or Cloud/CDN dependencies.
 */

import type { MediaArtifact } from '../artifact.js';
import type { MediaPayload, OutputPayload } from '../source.js';
import type { MediaRepresentation, RepresentationCatalog } from '../representation/index.js';

export type PlaybackSourceKind = 'file' | 'blob' | 'artifact' | 'url' | 'stream' | 'representation';

export type StreamingProtocol = 'progressive' | 'hls' | 'dash' | 'custom';

export interface PlaybackStreamDescriptor {
  readonly protocol: StreamingProtocol;
  readonly manifestUri?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly isLive?: boolean | undefined;
}

export interface PlaybackMediaSource {
  readonly kind: PlaybackSourceKind;
  readonly uri?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly sizeBytes?: number | undefined;
  readonly durationSeconds?: number | undefined;
  readonly payload?: MediaPayload | OutputPayload | undefined;
  readonly artifact?: MediaArtifact | undefined;
  readonly representation?: MediaRepresentation | undefined;
  readonly representationCatalog?: RepresentationCatalog | undefined;
  readonly streamDescriptor?: PlaybackStreamDescriptor | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export class PlaybackSourceResolver {
  /**
   * Normalizes arbitrary input media (URL, Blob, Artifact, Representation, or Source) into a standard PlaybackMediaSource.
   */
  static resolve(input: unknown): PlaybackMediaSource {
    if (!input) {
      throw new Error('Cannot resolve empty playback source');
    }

    if (typeof input === 'string') {
      return {
        kind: 'url',
        uri: input,
      };
    }

    if (typeof input === 'object' && input !== null) {
      const candidate = input as Record<string, unknown>;

      // Check if it's already a PlaybackMediaSource
      if ('kind' in candidate && typeof candidate.kind === 'string') {
        return candidate as unknown as PlaybackMediaSource;
      }

      // Check if it's a MediaRepresentation (V2.4)
      if ('canonicalKey' in candidate && 'identity' in candidate && 'lifecycleState' in candidate) {
        const rep = candidate as unknown as MediaRepresentation;
        const uri = typeof rep.storage === 'object' && rep.storage && 'uri' in rep.storage ? (rep.storage as { uri: string }).uri : undefined;
        const payload = typeof rep.storage === 'object' && rep.storage && 'readRange' in rep.storage ? (rep.storage as OutputPayload) : undefined;
        return {
          kind: 'representation',
          representation: rep,
          uri,
          payload,
          sizeBytes: rep.sizeBytes,
          durationSeconds: rep.durationSeconds,
          mimeType: rep.mediaType === 'video' ? `video/${rep.container}` : `audio/${rep.container}`,
          metadata: rep.metadata,
        };
      }

      // Check if it's a VME MediaArtifact
      if ('id' in candidate && 'role' in candidate && 'provenance' in candidate) {
        const artifact = candidate as unknown as MediaArtifact;
        return {
          kind: 'artifact',
          artifact,
          mimeType: artifact.mimeType,
          sizeBytes: artifact.sizeBytes,
          payload: artifact.payload,
        };
      }

      // Check if it's a browser File or Blob (duck-typed for platform independence)
      if ('size' in candidate && 'type' in candidate && typeof (candidate as { slice?: unknown }).slice === 'function') {
        const isFile = 'name' in candidate && typeof candidate.name === 'string';
        return {
          kind: isFile ? 'file' : 'blob',
          sizeBytes: candidate.size as number,
          mimeType: candidate.type as string,
          payload: {
            kind: 'blob',
            sizeBytes: candidate.size as number,
            mimeType: candidate.type as string,
            readRange: async (start: number, end: number) => {
              const blobSlice = (candidate as { slice: (s: number, e: number) => { arrayBuffer(): Promise<ArrayBuffer> } }).slice(start, end);
              const buf = await blobSlice.arrayBuffer();
              return new Uint8Array(buf);
            },
          },
          metadata: {
            ...(isFile ? { name: candidate.name } : {}),
            rawBlob: candidate,
          },
        };
      }

      // Check if it's a VME MediaSource / MediaPayload
      if ('sourceType' in candidate || 'payload' in candidate) {
        return {
          kind: 'blob',
          uri: candidate.uri as string | undefined,
          mimeType: candidate.mimeType as string | undefined,
          sizeBytes: candidate.sizeBytes as number | undefined,
          payload: candidate.payload as MediaPayload | OutputPayload | undefined,
        };
      }
    }

    throw new Error('Unsupported playback source type');
  }
}
