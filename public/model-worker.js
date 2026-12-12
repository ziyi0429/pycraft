import { pipeline, TextStreamer } from "https://esm.run/@huggingface/transformers@3.7.2";

const MODEL_ID = "onnx-community/Qwen3-0.6B-ONNX";
let generator;
let loading;

async function loadModel(requestId) {
  if (generator) return generator;
  if (!loading) {
    loading = (async () => {
      self.postMessage({ type: "status", requestId, message: "正在加载本地模型运行时…" });
      const progress_callback = (progress) => {
        if (progress.status === "progress") {
          const percent = Math.floor(progress.progress || 0);
          self.postMessage({
            type: "status",
            requestId,
            message: `正在下载模型 ${percent}%…（首次加载，之后会缓存）`,
          });
        } else if (progress.status === "initiate") {
          self.postMessage({
            type: "status",
            requestId,
            message: `正在下载 ${progress.file || "模型文件"}…`,
          });
        }
      };
      let device = "wasm";
      try {
        if (self.navigator?.gpu && await self.navigator.gpu.requestAdapter()) device = "webgpu";
      } catch {
        device = "wasm";
      }
      if (device === "wasm") {
        self.postMessage({
          type: "status",
          requestId,
          message: "当前设备使用 CPU/WASM 加载模型，速度取决于设备性能…",
        });
      }
      try {
        return await pipeline("text-generation", MODEL_ID, { dtype: "q4", device, progress_callback });
      } catch (error) {
        if (device !== "webgpu") throw error;
        self.postMessage({
          type: "status",
          requestId,
          message: "GPU 初始化失败，正在改用兼容性更好的 CPU/WASM…",
        });
        return pipeline("text-generation", MODEL_ID, { dtype: "q4", device: "wasm", progress_callback });
      }
    })().finally(() => {
      loading = null;
    });
  }
  generator = await loading;
  return generator;
}

self.onmessage = async ({ data }) => {
  const { requestId, messages } = data;
  try {
    const model = await loadModel(requestId);
    self.postMessage({ type: "status", requestId, message: "模型已加载，正在生成…" });
    const streamer = new TextStreamer(model.tokenizer, {
      skip_prompt: true,
      callback_function: (text) => self.postMessage({ type: "token", requestId, text }),
    });
    await model(messages, {
      max_new_tokens: 512,
      do_sample: false,
      streamer,
    });
    self.postMessage({ type: "done", requestId });
  } catch (error) {
    self.postMessage({
      type: "done",
      requestId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
