import { WorkerPipelineExecutor, validateWorkerMessage, serializeVmeError, createMessageId, WORKER_PROTOCOL_VERSION, WebCodecsProbe } from './chunk-6CFHGSCK.js';

// src/backends/webcodecs/pipeline.worker.ts
var ctx = self;
var executor = new WorkerPipelineExecutor();
var currentOperationId = "op_worker_idle";
function postWorkerMessage(message, transfer = []) {
  ctx.postMessage(message, { transfer });
}
ctx.onmessage = async (event) => {
  let validated;
  try {
    validated = validateWorkerMessage(event.data);
  } catch (err) {
    const errorMsg = {
      protocolVersion: WORKER_PROTOCOL_VERSION,
      messageId: createMessageId("err"),
      operationId: currentOperationId,
      type: "TRANSCODE_ERROR",
      protocolTime: Date.now(),
      error: serializeVmeError(err, currentOperationId)
    };
    postWorkerMessage(errorMsg);
    return;
  }
  currentOperationId = validated.operationId;
  switch (validated.type) {
    case "INIT": {
      const isAvailable = WebCodecsProbe.isWebCodecsAvailable();
      const initAck = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId("ack"),
        operationId: validated.operationId,
        type: "INIT_ACK",
        protocolTime: Date.now(),
        capabilities: {
          backendId: "webcodecs-worker",
          backendName: "WebCodecs Worker Processing Backend",
          supportedMediaKinds: ["video", "audio"],
          supportedVideoCodecs: isAvailable ? ["avc1.42E01E", "avc1.4D401F", "avc1.640028", "vp09.00.10.08"] : [],
          supportedAudioCodecs: isAvailable ? ["mp4a.40.2", "opus"] : [],
          supportedImageFormats: [],
          supportedContainers: ["mp4", "webm"],
          isHardwareAccelerated: false,
          runsOffMainThread: true,
          supportsZeroCopy: true,
          maxConcurrentOperations: 1
        }
      };
      postWorkerMessage(initAck);
      break;
    }
    case "TRANSCODE_START": {
      try {
        const result = await executor.execute(validated, (progress) => {
          const progressMsg = {
            protocolVersion: WORKER_PROTOCOL_VERSION,
            messageId: createMessageId("prog"),
            operationId: validated.operationId,
            type: "TRANSCODE_PROGRESS",
            protocolTime: Date.now(),
            progress
          };
          postWorkerMessage(progressMsg);
        });
        const successMsg = {
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: createMessageId("succ"),
          operationId: validated.operationId,
          type: "TRANSCODE_SUCCESS",
          protocolTime: Date.now(),
          result
        };
        const transferables = [];
        if (result.outputBuffer && result.outputBuffer instanceof ArrayBuffer) {
          transferables.push(result.outputBuffer);
        }
        postWorkerMessage(successMsg, transferables);
      } catch (err) {
        const errorMsg = {
          protocolVersion: WORKER_PROTOCOL_VERSION,
          messageId: createMessageId("err"),
          operationId: validated.operationId,
          type: "TRANSCODE_ERROR",
          protocolTime: Date.now(),
          error: serializeVmeError(err, validated.operationId)
        };
        postWorkerMessage(errorMsg);
      }
      break;
    }
    case "TRANSCODE_CANCEL": {
      executor.cancel(validated.reason);
      const cancelAck = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId("ack"),
        operationId: validated.operationId,
        type: "CANCEL_ACK",
        protocolTime: Date.now()
      };
      postWorkerMessage(cancelAck);
      break;
    }
    case "DISPOSE": {
      executor.cancel("Worker disposing");
      const disposeAck = {
        protocolVersion: WORKER_PROTOCOL_VERSION,
        messageId: createMessageId("ack"),
        operationId: validated.operationId,
        type: "DISPOSE_ACK",
        protocolTime: Date.now()
      };
      postWorkerMessage(disposeAck);
      break;
    }
  }
};
ctx.onerror = (event) => {
  const errorMsg = {
    protocolVersion: WORKER_PROTOCOL_VERSION,
    messageId: createMessageId("err"),
    operationId: currentOperationId,
    type: "TRANSCODE_ERROR",
    protocolTime: Date.now(),
    error: {
      category: "INTERNAL",
      code: "ERR_UNCAUGHT_WORKER_EXCEPTION",
      message: event.message || "Uncaught error inside WebCodecs Worker",
      operationId: currentOperationId,
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    }
  };
  postWorkerMessage(errorMsg);
};
ctx.onunhandledrejection = (event) => {
  const errorMsg = {
    protocolVersion: WORKER_PROTOCOL_VERSION,
    messageId: createMessageId("err"),
    operationId: currentOperationId,
    type: "TRANSCODE_ERROR",
    protocolTime: Date.now(),
    error: {
      category: "INTERNAL",
      code: "ERR_UNHANDLED_WORKER_REJECTION",
      message: event.reason instanceof Error ? event.reason.message : String(event.reason),
      operationId: currentOperationId,
      isRetryable: false,
      hasFallback: false,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    }
  };
  postWorkerMessage(errorMsg);
};
//# sourceMappingURL=pipeline.worker.js.map
//# sourceMappingURL=pipeline.worker.js.map