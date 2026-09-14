/**
 * Universal Media Engine (VME) - WebCodecs Worker Script
 * Dedicated Worker execution entry point.
 */

/// <reference lib="webworker" />

import { WebCodecsProbe } from '../../adapters/browser/webcodecs/webcodecs-probe.js';
import { WorkerPipelineExecutor } from './worker-pipeline-executor.js';
import {
  createMessageId,
  serializeVmeError,
  validateWorkerMessage,
  WORKER_PROTOCOL_VERSION,
  type InitAckMessage,
  type MainToWorkerMessage,
  type TranscodeErrorMessage,
  type TranscodeProgressMessage,
  type TranscodeSuccessMessage,
  type CancelAckMessage,
  type DisposeAckMessage,
} from './worker-protocol.js';

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;
const executor = new WorkerPipelineExecutor();

let currentOperationId = 'op_worker_idle';

function postWorkerMessage(message: unknown, transfer: Transferable[] = []): void {
  ctx.postMessage(message, { transfer });
}

ctx.onmessage = async (event: MessageEvent<unknown>) => {
  let validated: MainToWorkerMessage;

  try {
    validated = validateWorkerMessage(event.data) as MainToWorkerMessage;
  } catch (err) {
    const errorMsg: TranscodeErrorMessage = {
      protocolVersion: WORKER_PROTOCOL_VERSION,
      messageId: createMessageId('err'),
      operationId: currentOperationId,
      type: 'TRANSCODE_ERROR',
      protocolTime: Date.now(),
      error: serializeVmeError(err, currentOperationId),
    };
    postWorkerMessage(errorMsg);
    return;
  }

  currentOperationId = validated.operationId;

  switch (validated.type) {
    case 'INIT': {
      const isAvailable = WebCodecsProbe.isWebCodecsAvailable();
      const initAck: InitAckMessage = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId('ack'),
        operationId: validated.operationId,
        type: 'INIT_ACK',
        protocolTime: Date.now(),
        capabilities: {
          backendId: 'webcodecs-worker',
          backendName: 'WebCodecs Worker Processing Backend',
          supportedMediaKinds: ['video', 'audio'],
          supportedVideoCodecs: isAvailable ? ['avc1.42E01E', 'avc1.4D401F', 'avc1.640028', 'vp09.00.10.08'] : [],
          supportedAudioCodecs: isAvailable ? ['mp4a.40.2', 'opus'] : [],
          supportedImageFormats: [],
          supportedContainers: ['mp4', 'webm'],
          isHardwareAccelerated: false,
          runsOffMainThread: true,
          supportsZeroCopy: true,
          maxConcurrentOperations: 1,
        },
      };
      postWorkerMessage(initAck);
      break;
    }

    case 'TRANSCODE_START': {
      try {
        const result = await executor.execute(validated, (progress) => {
          const progressMsg: TranscodeProgressMessage = {
            protocolVersion: WORKER_PROTOCOL_VERSION,
            messageId: createMessageId('prog'),
            operationId: validated.operationId,
            type: 'TRANSCODE_PROGRESS',
            protocolTime: Date.now(),
            progress,
          };
          postWorkerMessage(progressMsg);
        });

        const successMsg: TranscodeSuccessMessage = {
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: createMessageId('succ'),
          operationId: validated.operationId,
          type: 'TRANSCODE_SUCCESS',
          protocolTime: Date.now(),
          result,
        };

        const transferables: Transferable[] = [];
        if (result.outputBuffer && result.outputBuffer instanceof ArrayBuffer) {
          transferables.push(result.outputBuffer);
        }

        postWorkerMessage(successMsg, transferables);
      } catch (err) {
        const errorMsg: TranscodeErrorMessage = {
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: createMessageId('err'),
          operationId: validated.operationId,
          type: 'TRANSCODE_ERROR',
          protocolTime: Date.now(),
          error: serializeVmeError(err, validated.operationId),
        };
        postWorkerMessage(errorMsg);
      }
      break;
    }

    case 'TRANSCODE_CANCEL': {
      executor.cancel(validated.reason);
      const cancelAck: CancelAckMessage = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId('ack'),
        operationId: validated.operationId,
        type: 'CANCEL_ACK',
        protocolTime: Date.now(),
      };
      postWorkerMessage(cancelAck);
      break;
    }

    case 'DISPOSE': {
      executor.cancel('Worker disposing');
      const disposeAck: DisposeAckMessage = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId('ack'),
        operationId: validated.operationId,
        type: 'DISPOSE_ACK',
        protocolTime: Date.now(),
      };
      postWorkerMessage(disposeAck);
      break;
    }
  }
};

ctx.onerror = (event: ErrorEvent) => {
  const errorMsg: TranscodeErrorMessage = {
    protocolVersion: WORKER_PROTOCOL_VERSION,
    messageId: createMessageId('err'),
    operationId: currentOperationId,
    type: 'TRANSCODE_ERROR',
    protocolTime: Date.now(),
    error: {
      category: 'INTERNAL',
      code: 'ERR_UNCAUGHT_WORKER_EXCEPTION',
      message: event.message || 'Uncaught error inside WebCodecs Worker',
      operationId: currentOperationId,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    },
  };
  postWorkerMessage(errorMsg);
};

ctx.onunhandledrejection = (event: PromiseRejectionEvent) => {
  const errorMsg: TranscodeErrorMessage = {
    protocolVersion: WORKER_PROTOCOL_VERSION,
    messageId: createMessageId('err'),
    operationId: currentOperationId,
    type: 'TRANSCODE_ERROR',
    protocolTime: Date.now(),
    error: {
      category: 'INTERNAL',
      code: 'ERR_UNHANDLED_WORKER_REJECTION',
      message: event.reason instanceof Error ? event.reason.message : String(event.reason),
      operationId: currentOperationId,
      isRetryable: false,
      hasFallback: false,
      timestamp: new Date().toISOString(),
    },
  };
  postWorkerMessage(errorMsg);
};
