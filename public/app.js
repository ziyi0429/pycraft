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
let storageWarningShown = false;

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

function localAssistantAnswer(prompt, code) {
  const text = prompt.trim();
  const lowered = text.toLowerCase();
  if (/(你好|hello|hi|hey)/i.test(text)) {
    return { message: "你好，我是 PyCraft 自研助手。可以帮你编写、解释或调试 Python 项目。" };
  }
  if (/(解释|说明|explain)/i.test(text)) {
    if (!code.trim()) return { message: "当前编辑器还没有代码。你可以先描述想创建的项目。" };
    const lines = code.split("\n").filter((line) => line.trim());
    const functions = [...code.matchAll(/^def\s+([A-Za-z_][A-Za-z0-9_]*)/gm)].map((match) => match[1]);
    const classes = [...code.matchAll(/^class\s+([A-Za-z_][A-Za-z0-9_]*)/gm)].map((match) => match[1]);
    const summary = [`这段代码共有 ${lines.length} 行有效代码。`];
    if (functions.length) summary.push(`包含函数：${functions.slice(0, 8).join("、")}。`);
    if (classes.length) summary.push(`包含类：${classes.slice(0, 8).join("、")}。`);
    if (!functions.length && !classes.length) summary.push("主要由顺序执行的语句组成。");
    return { message: summary.join(" ") };
  }
  if (/(todo|待办|任务)/i.test(text)) {
    return {
      message: "我已经为你生成了一个待办任务小项目。",
      code: `tasks = []


def add_task(title: str) -> None:
    tasks.append({"title": title, "done": False})
    print(f"已添加: {title}")


def list_tasks() -> None:
    if not tasks:
        print("暂无任务")
        return
    for index, task in enumerate(tasks, start=1):
        status = "✓" if task["done"] else "○"
        print(f"{index}. {status} {task['title']}")


def complete_task(index: int) -> None:
    task = tasks[index - 1]
    task["done"] = True
    print(f"已完成: {task['title']}")


add_task("学习 Python")
add_task("用 PyCraft 做一个项目")
list_tasks()
complete_task(1)
list_tasks()
`,
    };
  }
  if (/(猜数字|guess)/i.test(text)) {
    return {
      message: "已生成一个包含输入校验的猜数字游戏。",
      code: `import random

answer = random.randint(1, 100)
attempts = 0

print("我想了一个 1 到 100 之间的数字。")
while True:
    try:
        guess = int(input("请输入数字："))
    except ValueError:
        print("请输入整数！")
        continue

    attempts += 1
    if guess < answer:
        print("太小了，再试一次。")
    elif guess > answer:
        print("太大了，再试一次。")
    else:
        print(f"答对了！你用了 {attempts} 次。")
        break
`,
    };
  }
  if (/(计算器|calculator)/i.test(text)) {
    return {
      message: "已生成一个支持加减乘除的计算器。",
      code: `def calculate(a: float, op: str, b: float) -> float:
    operations = {
        "+": lambda: a + b,
        "-": lambda: a - b,
        "*": lambda: a * b,
        "/": lambda: a / b,
    }
    if op not in operations:
        raise ValueError("不支持的运算符")
    if op == "/" and b == 0:
        raise ZeroDivisionError("除数不能为零")
    return operations[op]()


print(calculate(12, "+", 8))
print(calculate(12, "*", 3))
`,
    };
  }
  if (/(测试|test)/i.test(text)) {
    const source = code || "def add(a, b):\n    return a + b\n";
    return {
      message: "我在代码末尾添加了一个最小断言示例。",
      code: `${source}\n\n# 示例断言\nassert add(1, 2) == 3\nprint('测试通过')\n`,
    };
  }
  if (/(优化|重构|optimize|refactor)/i.test(text)) {
    return {
      message: "优化建议：使用清晰的函数和类型提示，避免重复计算，处理异常输入，并为关键逻辑添加测试。",
    };
  }
  return {
    message: "我可以帮你生成待办应用、猜数字游戏或计算器，也可以解释、优化或为当前代码添加测试。",
  };
}

function sendPrompt() {
  const prompt = promptInput.value.trim();
  if (!prompt) return;

  chatMessages.insertAdjacentHTML("beforeend", `<div class="user-message"><p>${escapeHtml(prompt)}</p></div>`);
  promptInput.value = "";
  chatMessages.scrollTop = chatMessages.scrollHeight;
  showPanel("chat");

  const result = localAssistantAnswer(prompt, codeEditor.value);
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
