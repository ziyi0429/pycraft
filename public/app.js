const codeEditor = document.getElementById("codeEditor");
const appScriptUrl = document.currentScript.src;
const lineNumbers = document.getElementById("lineNumbers");
const runButton = document.getElementById("runButton");
const consoleOutput = document.getElementById("consoleOutput");
const consoleStatus = document.getElementById("consoleStatus");
const consoleView = document.getElementById("consoleView");
const chatView = document.getElementById("chatView");
const promptInput = document.getElementById("promptInput");
const chatMessages = document.getElementById("chatMessages");
const projectName = document.getElementById("projectName");
const fileDot = document.querySelector(".file-dot");
const sendButton = document.getElementById("sendPrompt");
const MODEL_ID = "Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC";
const WEBLLM_MODULE = "https://esm.run/@mlc-ai/web-llm@0.2.89";
let storageWarningShown = false;
let modelEngine;
let modelLoading;
const conversation = [{
  role: "system",
  content: "你是 PyCraft 的 Python 编程助手。用中文回答。用户要代码时，提供可运行、带必要说明的 Python 代码，并使用 ```python 代码块。不要声称已运行代码。",
}];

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
updateLines();
fileDot.classList.remove("changed");

function runCode() {
  runButton.classList.add("running");
  runButton.querySelector("span").textContent = "运行中";
  consoleStatus.textContent = "正在启动 Python...";
  consoleOutput.innerHTML = '<span class="muted">正在加载浏览器内 Python 运行时（首次使用需要下载）...</span>';
  showPanel("console");

  let stdout = "";
  let stderr = "";
  let ready = false;
  const started = performance.now();
  let timeout;
  let worker;

  const finish = (exitCode, error = "") => {
    clearTimeout(timeout);
    worker?.terminate();
    let html = '<span class="muted">$ python main.py</span>';
    if (stdout) html += `\n${escapeHtml(stdout)}`;
    if (stderr || error) html += `\n<span class="console-error">${escapeHtml([stderr, error].filter(Boolean).join("\n"))}</span>`;
    html += `\n\n<span class="${exitCode === 0 ? "console-success" : "console-error"}">进程退出，代码 ${exitCode} · ${Math.round(performance.now() - started)} ms</span>`;
    consoleOutput.innerHTML = html;
    consoleStatus.textContent = exitCode === 0 ? "运行成功" : "运行失败";
    runButton.classList.remove("running");
    runButton.querySelector("span").textContent = "运行";
    fileDot.classList.remove("changed");
  };

  try {
    worker = new Worker(new URL("pyodide-worker.js", appScriptUrl));
    timeout = setTimeout(() => {
      finish(124, ready ? "执行超时（最多 8 秒）" : "Python 运行时加载超时，请检查网络后重试");
    }, 90_000);
    worker.onmessage = (event) => {
      const message = event.data;
      if (message.type === "ready") {
        ready = true;
        consoleStatus.textContent = "正在执行...";
        consoleOutput.innerHTML = '<span class="muted">$ python main.py</span>';
        clearTimeout(timeout);
        timeout = setTimeout(() => finish(124, "执行超时（最多 8 秒）"), 8_000);
      } else if (message.type === "stdout") {
        stdout += message.text;
      } else if (message.type === "stderr") {
        stderr += message.text;
      } else if (message.type === "done") {
        finish(message.exitCode, message.error || "");
      }
    };
    worker.onerror = (event) => finish(1, event.message || "无法启动 Python 运行时");
    worker.postMessage({ code: codeEditor.value });
  } catch (error) {
    finish(1, error.message);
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
  chatView.hidden = name !== "chat";
}

document.querySelectorAll(".panel-tab").forEach((tab) => {
  tab.addEventListener("click", () => showPanel(tab.dataset.output));
});

async function getLocalModel(statusElement) {
  if (!navigator.gpu) {
    throw new Error("此浏览器不支持 WebGPU。请使用新版 Chrome 或 Edge，并启用硬件加速。");
  }
  if (!modelLoading && !modelEngine) {
    modelLoading = (async () => {
      statusElement.textContent = "检查可用的图形设备…";
      if (!await navigator.gpu.requestAdapter()) {
        throw new Error("没有可用的 WebGPU 图形设备，请启用浏览器硬件加速后重试。");
      }
      statusElement.textContent = "连接模型加载器…";
      const { CreateWebWorkerMLCEngine } = await import(WEBLLM_MODULE);
      const worker = new Worker(new URL("webllm-worker.js", appScriptUrl), { type: "module" });
      try {
        modelEngine = await CreateWebWorkerMLCEngine(worker, MODEL_ID, {
          initProgressCallback: (progress) => {
            statusElement.textContent = progress.text || "正在加载本地模型…";
          },
        });
        return modelEngine;
      } catch (error) {
        worker.terminate();
        throw error;
      }
    })().finally(() => {
      modelLoading = null;
    });
  }
  return modelEngine || modelLoading;
}

function createAssistantMessage() {
  const message = document.createElement("div");
  message.className = "assistant-message";
  message.innerHTML = `
    <div class="assistant-avatar">P</div>
    <div>
      <div class="message-meta">PyCraft 本地模型 <span>Qwen2.5-Coder 0.5B</span></div>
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
    responseElement.textContent = "检查浏览器 WebGPU…";
    const engine = await getLocalModel(responseElement);
    responseElement.textContent = "正在生成…";
    const code = codeEditor.value.trim().slice(-4000);
    const userContent = code
      ? `${prompt}\n\n当前编辑器代码：\n\`\`\`python\n${code}\n\`\`\``
      : prompt;
    while (conversation.length > 3) conversation.splice(1, 2);
    conversation.push({ role: "user", content: userContent });
    userMessageAdded = true;
    const chunks = await engine.chat.completions.create({
      messages: conversation,
      model: MODEL_ID,
      stream: true,
      temperature: 0.3,
      max_tokens: 768,
    });
    let answer = "";
    for await (const chunk of chunks) {
      answer += chunk.choices[0]?.delta?.content || "";
      responseElement.textContent = answer;
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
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
