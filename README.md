# pycraft
在线 Python 编程工作台

PyCraft 是一个轻量级的在线 Python 工作台，包含代码编辑器、终端运行结果和本地规则版代码助手。当前助手不是 AI 模型。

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
- 本地规则助手：按内置模板生成待办应用、猜数字游戏和计算器
- 代码解释、优化建议和测试辅助
- 深色主题与浅色主题

当前代码助手只使用本地规则与模板，不会调用第三方 AI 服务，也不具备语言模型的理解和生成能力。

GitHub Pages 提供静态托管，不会部署 `server.py`；在线版不使用服务器端 Python 执行 API。Pyodide 核心运行时由 GitHub Actions 从 [Pyodide GitHub Release](https://github.com/pyodide/pyodide/releases/tag/0.27.7) 下载并随站点发布，遵循其 MPL-2.0 许可证。

## 测试

```bash
python3 -m unittest discover -s tests -v
```
