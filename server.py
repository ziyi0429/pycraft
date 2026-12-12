from __future__ import annotations

import json
import os
import re
import resource
import subprocess
import tempfile
import threading
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse


HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8000"))
ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"


class LocalPythonAssistant:
    """A small, dependency-free coding assistant for project scaffolding.

    This intentionally uses local templates and code-generation rules rather than
    calling a third-party model API.
    """

    def _is_greeting(self, text: str) -> bool:
        return bool(re.search(r"\b(你好|hello|hi|hey)\b", text.lower()))

    def answer(self, prompt: str, current_code: str) -> dict:
        text = prompt.strip()
        lowered = text.lower()

        if self._is_greeting(text):
            return {
                "message": "你好，我是 PyCraft 自研助手。可以帮你编写、解释或调试 Python 项目。",
                "code": None,
                "suggestions": ["创建一个待办应用", "解释当前代码", "找出代码中的问题"],
            }

        if any(word in lowered for word in ("解释", "说明", "explain")):
            summary = self._code_summary(current_code)
            return {
                "message": summary,
                "code": None,
                "suggestions": ["优化这段代码", "添加注释", "为它写测试"],
            }

        if any(word in lowered for word in ("todo", "待办", "任务")):
            code = """tasks = []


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
"""
            return {
                "message": "我已经为你生成了一个待办任务小项目。",
                "code": code,
                "suggestions": ["保存并运行", "增加删除任务功能", "改成命令行菜单"],
            }

        if any(word in lowered for word in ("猜数字", "guess")):
            code = """import random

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
"""
            return {
                "message": "已生成一个包含输入校验的猜数字游戏。",
                "code": code,
                "suggestions": ["限制最大尝试次数", "添加分数记录", "改成图形界面"],
            }

        if any(word in lowered for word in ("计算器", "calculator")):
            code = """def calculate(a: float, op: str, b: float) -> float:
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
"""
            return {
                "message": "已生成一个支持加减乘除的计算器。",
                "code": code,
                "suggestions": ["添加交互输入", "支持括号表达式", "添加单元测试"],
            }

        if any(word in lowered for word in ("测试", "test")):
            code = current_code or 'def add(a, b):\n    return a + b\n'
            code += "\n\n# 示例断言\nassert add(1, 2) == 3\nprint('测试通过')\n"
            return {
                "message": "我在代码末尾添加了一个最小断言示例。",
                "code": code,
                "suggestions": ["使用 pytest", "覆盖边界情况", "解释测试失败"],
            }

        if any(word in lowered for word in ("优化", "重构", "optimize", "refactor")):
            return {
                "message": "优化建议：使用清晰的函数和类型提示，避免重复计算，处理异常输入，并为关键逻辑添加测试。",
                "code": None,
                "suggestions": ["重命名变量", "拆分长函数", "给函数添加类型提示"],
            }

        return {
            "message": "我可以帮你：生成待办应用、猜数字游戏或计算器；解释、优化或为当前代码添加测试。",
            "code": None,
            "suggestions": ["创建待办应用", "生成猜数字游戏", "解释当前代码"],
        }

    def _code_summary(self, code: str) -> str:
        if not code.strip():
            return "当前编辑器还没有代码。你可以先描述想创建的项目。"

        lines = [line.strip() for line in code.splitlines() if line.strip()]
        functions = re.findall(r"^def\s+([A-Za-z_][A-Za-z0-9_]*)", code, re.MULTILINE)
        classes = re.findall(r"^class\s+([A-Za-z_][A-Za-z0-9_]*)", code, re.MULTILINE)
        imports = re.findall(r"^(?:import|from)\s+", code, re.MULTILINE)

        parts = [f"这段代码共有 {len(lines)} 行有效代码。"]
        if functions:
            parts.append("包含函数：" + "、".join(functions[:8]) + "。")
        if classes:
            parts.append("包含类：" + "、".join(classes[:8]) + "。")
        if imports:
            parts.append("使用了外部模块或标准库导入。")
        if not functions and not classes:
            parts.append("主要由顺序执行的语句组成。")
        return " ".join(parts)


assistant = LocalPythonAssistant()


def limit_resources() -> None:
    resource.setrlimit(resource.RLIMIT_CPU, (5, 5))
    resource.setrlimit(resource.RLIMIT_FSIZE, (1_000_000, 1_000_000))
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def log_message(self, fmt: str, *args) -> None:
        print(f"[{time.strftime('%H:%M:%S')}] {fmt % args}")

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "无效的 JSON 请求"})
            return

        if path == "/api/run":
            self.handle_run(data)
        elif path == "/api/ai":
            self.handle_ai(data)
        else:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "接口不存在"})

    def handle_run(self, data: dict) -> None:
        code = data.get("code", "")
        if not isinstance(code, str):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "code 必须是字符串"})
            return
        if len(code) > 100_000:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "代码长度不能超过 100 KB"})
            return

        with tempfile.TemporaryDirectory(prefix="pycraft-") as temp_dir:
            source = Path(temp_dir) / "main.py"
            source.write_text(code, encoding="utf-8")
            started = time.monotonic()
            try:
                result = subprocess.run(
                    ["python3", str(source)],
                    cwd=temp_dir,
                    capture_output=True,
                    text=True,
                    timeout=5,
                    env={
                        "HOME": temp_dir,
                        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
                        "LANG": "C.UTF-8",
                        "PYTHONUNBUFFERED": "1",
                        "PYTHONDONTWRITEBYTECODE": "1",
                    },
                    preexec_fn=limit_resources,
                )
                elapsed = round((time.monotonic() - started) * 1000)
                self.send_json(
                    HTTPStatus.OK,
                    {
                        "stdout": result.stdout,
                        "stderr": result.stderr,
                        "exitCode": result.returncode,
                        "elapsed": elapsed,
                    },
                )
            except subprocess.TimeoutExpired as error:
                elapsed = round((time.monotonic() - started) * 1000)
                stdout = error.stdout.decode("utf-8", "replace") if isinstance(error.stdout, bytes) else (error.stdout or "")
                stderr = error.stderr.decode("utf-8", "replace") if isinstance(error.stderr, bytes) else (error.stderr or "")
                stderr += "\n执行超时（最多 5 秒）"
                self.send_json(
                    HTTPStatus.OK,
                    {"stdout": stdout, "stderr": stderr.strip(), "exitCode": 124, "elapsed": elapsed},
                )
            except OSError as error:
                self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(error)})

    def handle_ai(self, data: dict) -> None:
        prompt = data.get("prompt", "")
        code = data.get("code", "")
        if not isinstance(prompt, str) or not isinstance(code, str):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "请求参数格式错误"})
            return
        if len(prompt) > 2_000:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "问题长度不能超过 2 KB"})
            return
        result = assistant.answer(prompt, code)
        self.send_json(HTTPStatus.OK, result)


def main() -> None:
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"PyCraft is running at http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
