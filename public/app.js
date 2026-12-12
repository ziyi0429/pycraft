const codeEditor = document.getElementById("codeEditor");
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
  localStorage.setItem("pycraft-code", codeEditor.value);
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

const savedCode = localStorage.getItem("pycraft-code");
if (savedCode) codeEditor.value = savedCode;
updateLines();
fileDot.classList.remove("changed");

async function runCode() {
  runButton.classList.add("running");
  runButton.querySelector("span").textContent = "运行中";
  consoleStatus.textContent = "正在执行...";
  consoleOutput.innerHTML = '<span class="muted">$ python main.py</span>';
  showPanel("console");

  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: codeEditor.value })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "执行失败");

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
  chatView.hidden = name !== "chat";
}

document.querySelectorAll(".panel-tab").forEach((tab) => {
  tab.addEventListener("click", () => showPanel(tab.dataset.output));
});

async function sendPrompt() {
  const prompt = promptInput.value.trim();
  if (!prompt) return;

  chatMessages.insertAdjacentHTML("beforeend", `<div class="user-message"><p>${escapeHtml(prompt)}</p></div>`);
  promptInput.value = "";
  chatMessages.scrollTop = chatMessages.scrollHeight;
  showPanel("chat");

  try {
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, code: codeEditor.value })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "助手请求失败");

    const applyButton = result.code
      ? `<button class="apply-code" data-generated-code="${encodeURIComponent(result.code)}">应用到编辑器</button>`
      : "";
    chatMessages.insertAdjacentHTML("beforeend", `
      <div class="assistant-message">
        <div class="assistant-avatar">P</div>
        <div>
          <div class="message-meta">PyCraft AI <span>本地助手</span></div>
          <p>${escapeHtml(result.message)}</p>
          ${applyButton}
        </div>
      </div>`);
  } catch (error) {
    chatMessages.insertAdjacentHTML("beforeend", `
      <div class="assistant-message">
        <div class="assistant-avatar">P</div>
        <div><p class="console-error">${escapeHtml(error.message)}</p></div>
      </div>`);
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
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
  localStorage.setItem("pycraft-theme", document.body.classList.contains("light") ? "light" : "dark");
});
if (localStorage.getItem("pycraft-theme") === "light") document.body.classList.add("light");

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
