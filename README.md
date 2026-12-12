# pycraft
在线 Python 编程与 AI 项目开发平台

PyCraft 是一个轻量级的在线 Python 工作台，包含代码编辑器、终端运行结果、本地项目助手和自研 AI 代码生成规则。

## 在线体验

GitHub Pages 会在推送到 `main` 后自动发布：<https://ziyi0429.github.io/pycraft/>。首次部署前，在仓库 Settings → Pages 中将 Build and deployment 的 Source 设为 GitHub Actions。
页面在浏览器 Web Worker 中通过 Pyodide 执行 Python，不需要托管后端。

## 本地启动

```bash
python3 server.py
```

打开 `http://127.0.0.1:8000`。

## 功能

- Python 代码编辑与保存
- 浏览器内运行 Python，并显示标准输出、错误和退出码
- 本地 AI 助手：生成待办应用、猜数字游戏、计算器等项目
- 代码解释、优化建议和测试辅助
- 深色主题与浅色主题

AI 助手使用本地规则与模板，不会调用第三方 AI 服务。它是早期规则版助手，并非训练好的语言模型。

GitHub Pages 提供静态托管，不会部署 `server.py`；在线版不使用服务器端 Python 执行 API。Pyodide 核心运行时由 GitHub Actions 从 [Pyodide GitHub Release](https://github.com/pyodide/pyodide/releases/tag/0.27.7) 下载并随站点发布，遵循其 MPL-2.0 许可证。

## 测试

```bash
python3 -m unittest discover -s tests -v
```
