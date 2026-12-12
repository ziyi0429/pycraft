importScripts("pyodide/pyodide.js");

let runtime;

self.onmessage = async (event) => {
  try {
    runtime ||= await loadPyodide({
      indexURL: new URL("pyodide/", self.location.href).href,
    });
    self.postMessage({ type: "ready" });
    runtime.setStdout({ batched: (text) => self.postMessage({ type: "stdout", text }) });
    runtime.setStderr({ batched: (text) => self.postMessage({ type: "stderr", text }) });
    await runtime.runPythonAsync(event.data.code);
    self.postMessage({ type: "done", exitCode: 0 });
  } catch (error) {
    self.postMessage({ type: "done", exitCode: 1, error: String(error) });
  }
};
