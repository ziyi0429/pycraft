import { VirtualShell } from "./shell.mjs";

const codeEditor = document.getElementById("codeEditor");
const appScriptUrl = import.meta.url;
const lineNumbers = document.getElementById("lineNumbers");
const runButton = document.getElementById("runButton");
const consoleOutput = document.getElementById("consoleOutput");
const consoleStatus = document.getElementById("consoleStatus");
const consoleView = document.getElementById("consoleView");
const shellView = document.getElementById("shellView");
const shellOutput = document.getElementById("shellOutput");
const shellInput = document.getElementById("shellInput");
const shellPrompt = document.getElementById("shellPrompt");
const chatView = document.getElementById("chatView");
const promptInput = document.getElementById("promptInput");
const chatMessages = document.getElementById("chatMessages");
const projectName = document.getElementById("projectName");
const fileDot = document.querySelector(".file-dot");
const sendButton = document.getElementById("sendPrompt");
const MODEL_ID = "onnx-community/Qwen3-0.6B-ONNX";
let storageWarningShown = false;
let virtualShell;
let modelWorker;
let requestId = 0;
const shellHistory = [];
let shellHistoryIndex = 0;
const pendingRequests = new Map();
const conversation = [{
  role: "system",
  content: "你是 PyCraft 的 Python 编程助手。用中文回答。用户要代码时，提供可运行、带必要说明的 Python 代码，并使用 ```python 代码块。不要声称已运行代码。",
}];

function updateVisualViewport() {
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const offsetTop = viewport?.offsetTop ?? 0;
  const bottomInset = Math.max(0, window.innerHeight - offsetTop - height);
  document.documentElement.style.setProperty("--visual-viewport-height", `${height}px`);
  document.documentElement.style.setProperty("--visual-viewport-bottom", `${bottomInset}px`);
}

updateVisualViewport();
window.addEventListener("resize", updateVisualViewport);
window.visualViewport?.addEventListener("resize", updateVisualViewport);
window.visualViewport?.addEventListener("scroll", updateVisualViewport);

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    warnStorageUnavailable();
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    warnStorageUnavailable();
  }
}

function warnStorageUnavailable() {
  if (storageWarningShown) return;
  storageWarningShown = true;
  showToast("浏览器存储不可用，代码和主题不会自动保存");
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function updateLines() {
  const count = codeEditor.value.split("\n").length;
  lineNumbers.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
  lineNumbers.scrollTop = codeEditor.scrollTop;
  fileDot.classList.add("changed");
  writeStorage("pycraft-code", codeEditor.value);
  if (virtualShell) {
    virtualShell.ensureFile("main.py", codeEditor.value);
    saveVirtualShell();
  }
}

codeEditor.addEventListener("input", updateLines);
codeEditor.addEventListener("scroll", () => {
  lineNumbers.scrollTop = codeEditor.scrollTop;
});
codeEditor.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    event.preventDefault();
    const start = codeEditor.selectionStart;
    const end = codeEditor.selectionEnd;
    codeEditor.setRangeText("    ", start, end, "end");
    updateLines();
  }
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    runCode();
  }
});

const savedCode = readStorage("pycraft-code");
if (savedCode) codeEditor.value = savedCode;
let shellSnapshot;
try {
  const savedShell = readStorage("pycraft-shell");
  shellSnapshot = savedShell ? JSON.parse(savedShell) : undefined;
} catch {
  showToast("终端文件记录损坏，已创建新的虚拟工作区");
}
virtualShell = new VirtualShell(shellSnapshot);
const mainFilePath = virtualShell.resolve("main.py");
if (virtualShell.files.has(mainFilePath)) {
  codeEditor.value = virtualShell.files.get(mainFilePath);
} else {
  virtualShell.ensureFile(mainFilePath, codeEditor.value);
}
updateLines();
fileDot.classList.remove("changed");

function saveVirtualShell() {
  if (virtualShell) writeStorage("pycraft-shell", JSON.stringify(virtualShell.snapshot()));
}

function executePython(code, callbacks = {}) {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let ready = false;
    let timeout;
    let worker;
    const started = performance.now();
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      worker?.terminate();
      resolve({ stdout, stderr, ...result, elapsed: Math.round(performance.now() - started) });
    };

    try {
      worker = new Worker(new URL("pyodide-worker.js", appScriptUrl));
      timeout = setTimeout(() => {
        finish({
          exitCode: 124,
          stderr: `${stderr}${ready ? "\n执行超时（最多 8 秒）" : "\nPython 运行时加载超时"}`,
        });
      }, 90_000);
      worker.onmessage = ({ data }) => {
        if (data.type === "ready") {
          ready = true;
          callbacks.onStatus?.("正在执行 Python…");
          clearTimeout(timeout);
          timeout = setTimeout(() => finish({
            exitCode: 124,
            stderr: `${stderr}\n执行超时（最多 8 秒）`,
          }), 8_000);
        } else if (data.type === "stdout") {
          stdout += data.text;
          callbacks.onStdout?.(data.text);
        } else if (data.type === "stderr") {
          stderr += data.text;
          callbacks.onStderr?.(data.text);
        } else if (data.type === "done") {
          finish({ exitCode: data.exitCode, stderr: data.error ? `${stderr}${data.error}` : stderr });
        }
      };
      worker.onerror = (event) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        worker?.terminate();
        reject(new Error(event.message || "无法启动 Python 运行时"));
      };
      worker.postMessage({ code });
    } catch (error) {
      clearTimeout(timeout);
      worker?.terminate();
      reject(error);
    }
  });
}

async function runCode() {
  runButton.classList.add("running");
  runButton.querySelector("span").textContent = "运行中";
  consoleStatus.textContent = "正在启动 Python...";
  consoleOutput.innerHTML = '<span class="muted">正在加载浏览器内 Python 运行时（首次使用需要下载）...</span>';
  showPanel("console");

  try {
    const result = await executePython(codeEditor.value, {
      onStatus: (status) => {
        consoleStatus.textContent = status;
        consoleOutput.innerHTML = '<span class="muted">$ python main.py</span>';
      },
    });
    let html = '<span class="muted">$ python main.py</span>';
    if (result.stdout) html += `\n${escapeHtml(result.stdout)}`;
    if (result.stderr) html += `\n<span class="console-error">${escapeHtml(result.stderr)}</span>`;
    html += `\n\n<span class="${result.exitCode === 0 ? "console-success" : "console-error"}">进程退出，代码 ${result.exitCode} · ${result.elapsed} ms</span>`;
    consoleOutput.innerHTML = html;
    consoleStatus.textContent = result.exitCode === 0 ? "运行成功" : "运行失败";
  } catch (error) {
    consoleOutput.innerHTML = `<span class="console-error">${escapeHtml(error.message)}</span>`;
    consoleStatus.textContent = "执行失败";
  } finally {
    runButton.classList.remove("running");
    runButton.querySelector("span").textContent = "运行";
    fileDot.classList.remove("changed");
  }
}

runButton.addEventListener("click", runCode);

document.getElementById("clearConsole").addEventListener("click", () => {
  consoleOutput.innerHTML = '<span class="muted">终端已清空。</span>';
  consoleStatus.textContent = "就绪";
});

function showPanel(name) {
  document.querySelectorAll(".panel-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.output === name);
  });
  consoleView.hidden = name !== "console";
  shellView.hidden = name !== "shell";
  chatView.hidden = name !== "chat";
}

document.querySelectorAll(".panel-tab").forEach((tab) => {
  tab.addEventListener("click", () => showPanel(tab.dataset.output));
});

function appendShellLine(text, className = "") {
  const line = document.createElement("div");
  if (className) line.className = className;
  line.textContent = text;
  shellOutput.append(line);
  shellOutput.scrollTop = shellOutput.scrollHeight;
  return line;
}

function syncMainFileToEditor() {
  const code = virtualShell.files.get("/workspace/main.py");
  if (code === undefined || codeEditor.value === code) return;
  codeEditor.value = code;
  updateLines();
  fileDot.classList.remove("changed");
}

async function executeShellPython(code) {
  const statusLine = appendShellLine("准备 Python 运行时…", "muted");
  const outputLine = appendShellLine("");
  const result = await executePython(code, {
    onStatus: (status) => { statusLine.textContent = status; },
    onStdout: (text) => { outputLine.textContent += text; },
    onStderr: (text) => { outputLine.textContent += text; outputLine.className = "console-error"; },
  });
  statusLine.textContent = `Python 退出，代码 ${result.exitCode} · ${result.elapsed} ms`;
  statusLine.className = result.exitCode === 0 ? "console-success" : "console-error";
  if (result.stderr && !outputLine.textContent.includes(result.stderr)) {
    outputLine.textContent += result.stderr;
  }
  appendShellLine("", "muted");
}

async function runShellCommand() {
  const line = shellInput.value.trim();
  if (!line) return;

  shellHistory.push(line);
  shellHistoryIndex = shellHistory.length;
  appendShellLine(`${virtualShell.prompt()} ${line}`, "shell-command");
  shellInput.value = "";
  shellInput.disabled = true;

  try {
    const result = virtualShell.execute(line);
    if (result.clear) shellOutput.replaceChildren();
    else if (result.output) appendShellLine(result.output);

    if (result.runPython) {
      saveVirtualShell();
      await executeShellPython(result.runPython.code);
    }

    syncMainFileToEditor();
    saveVirtualShell();
    shellPrompt.textContent = virtualShell.prompt();
  } catch (error) {
    appendShellLine(`bash: ${error.message}`, "console-error");
  } finally {
    shellInput.disabled = false;
    shellInput.focus();
    shellOutput.scrollTop = shellOutput.scrollHeight;
  }
}

document.getElementById("shellForm").addEventListener("submit", (event) => {
  event.preventDefault();
  runShellCommand();
});
shellInput.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp") {
    event.preventDefault();
    shellHistoryIndex = Math.max(0, shellHistoryIndex - 1);
    shellInput.value = shellHistory[shellHistoryIndex] || "";
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    shellHistoryIndex = Math.min(shellHistory.length, shellHistoryIndex + 1);
    shellInput.value = shellHistory[shellHistoryIndex] || "";
  }
});
document.getElementById("clearShell").addEventListener("click", () => {
  shellOutput.replaceChildren();
  shellInput.focus();
});

function getModelWorker() {
  if (modelWorker) return modelWorker;
  modelWorker = new Worker(new URL("model-worker.js", appScriptUrl), { type: "module" });
  modelWorker.onmessage = ({ data }) => {
    const pending = pendingRequests.get(data.requestId);
    if (!pending) return;
    if (data.type === "status") {
      pending.statusElement.textContent = data.message;
    } else if (data.type === "token") {
      pending.answer += data.text;
      pending.responseElement.textContent = pending.answer;
      chatMessages.scrollTop = chatMessages.scrollHeight;
    } else if (data.type === "done") {
      pendingRequests.delete(data.requestId);
      if (data.error) pending.reject(new Error(data.error));
      else pending.resolve(pending.answer);
    }
  };
  modelWorker.onerror = (event) => {
    const message = event.message || "请检查网络或设备可用内存";
    for (const pending of pendingRequests.values()) {
      pending.reject(new Error(`本地模型运行失败：${message}`));
    }
    pendingRequests.clear();
    modelWorker.terminate();
    modelWorker = null;
  };
  return modelWorker;
}

function generateWithLocalModel(messages, responseElement) {
  const id = ++requestId;
  const statusElement = responseElement;
  const worker = getModelWorker();
  return new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject, statusElement, responseElement, answer: "" });
    statusElement.textContent = "正在准备本地模型（首次加载需要下载模型文件）…";
    worker.postMessage({ requestId: id, messages });
  });
}

function createAssistantMessage() {
  const message = document.createElement("div");
  message.className = "assistant-message";
  message.innerHTML = `
    <div class="assistant-avatar">P</div>
    <div>
      <div class="message-meta">PyCraft 本地模型 <span>Qwen3 0.6B</span></div>
      <div class="assistant-response">准备加载模型…</div>
    </div>`;
  chatMessages.append(message);
  return message.querySelector(".assistant-response");
}

function addApplyCodeButton(responseElement, answer) {
  const codeBlock = answer.match(/```(?:python|py)\s*\n([\s\S]*?)```/i);
  if (!codeBlock) return;
  const button = document.createElement("button");
  button.className = "apply-code";
  button.textContent = "应用到编辑器";
  button.dataset.generatedCode = encodeURIComponent(codeBlock[1].trim());
  responseElement.parentElement.append(button);
}

function renderAssistantAnswer(responseElement, answer) {
  const codeBlock = answer.match(/```(?:python|py)\s*\n([\s\S]*?)```/i);
  if (!codeBlock) {
    responseElement.textContent = answer || "模型没有返回内容，请重试。";
    return;
  }

  const before = answer.slice(0, codeBlock.index).trim();
  const after = answer.slice(codeBlock.index + codeBlock[0].length).trim();
  responseElement.replaceChildren();
  if (before) responseElement.append(document.createTextNode(`${before}\n`));
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  code.textContent = codeBlock[1].trim();
  pre.append(code);
  responseElement.append(pre);
  if (after) responseElement.append(document.createTextNode(`\n${after}`));
}

async function sendPrompt() {
  const prompt = promptInput.value.trim();
  if (!prompt) {
    showToast("先描述一下你想构建的项目");
    return;
  }
  if (prompt.length > 2000) {
    showToast("问题太长，请控制在 2000 个字符以内");
    return;
  }

  chatMessages.insertAdjacentHTML("beforeend", `<div class="user-message"><p>${escapeHtml(prompt)}</p></div>`);
  promptInput.value = "";
  showPanel("chat");

  const responseElement = createAssistantMessage();
  chatMessages.scrollTop = chatMessages.scrollHeight;
  sendButton.disabled = true;
  promptInput.disabled = true;
  let userMessageAdded = false;

  try {
    const code = codeEditor.value.trim().slice(-4000);
    const userContent = code
      ? `${prompt}\n\n当前编辑器代码：\n\`\`\`python\n${code}\n\`\`\``
      : prompt;
    while (conversation.length > 3) conversation.splice(1, 2);
    conversation.push({ role: "user", content: userContent });
    userMessageAdded = true;
    const answer = await generateWithLocalModel(conversation, responseElement);
    renderAssistantAnswer(responseElement, answer);
    conversation.push({ role: "assistant", content: answer });
    addApplyCodeButton(responseElement, answer);
  } catch (error) {
    responseElement.classList.add("console-error");
    responseElement.textContent = `本地模型加载或生成失败：${error.message}`;
    if (userMessageAdded) conversation.pop();
  } finally {
    sendButton.disabled = false;
    promptInput.disabled = false;
    promptInput.focus();
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
}

chatMessages.addEventListener("click", (event) => {
  const button = event.target.closest(".apply-code");
  if (!button) return;
  codeEditor.value = decodeURIComponent(button.dataset.generatedCode);
  updateLines();
  fileDot.classList.remove("changed");
  showToast("代码已应用到编辑器");
});

document.getElementById("sendPrompt").addEventListener("click", sendPrompt);
promptInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendPrompt();
  }
});

document.getElementById("themeButton").addEventListener("click", () => {
  document.body.classList.toggle("light");
  writeStorage("pycraft-theme", document.body.classList.contains("light") ? "light" : "dark");
});
if (readStorage("pycraft-theme") === "light") document.body.classList.add("light");

document.getElementById("shareButton").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    showToast("项目链接已复制");
  } catch {
    showToast("当前浏览器无法复制链接");
  }
});

document.getElementById("newFileButton").addEventListener("click", () => {
  codeEditor.value = "";
  projectName.value = "untitled.py";
  document.getElementById("fileName").textContent = "main.py";
  document.getElementById("tabFileName").textContent = "main.py";
  updateLines();
  codeEditor.focus();
  showToast("已创建新文件");
});

projectName.addEventListener("input", () => {
  document.getElementById("fileName").textContent = projectName.value || "main.py";
  document.getElementById("tabFileName").textContent = projectName.value || "main.py";
});

document.querySelectorAll(".side-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".side-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 1800);
}
