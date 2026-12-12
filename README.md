# pycraft
在线 Python 编程工作台

PyCraft 是一个轻量级的在线 Python 工作台，包含代码编辑器、终端运行结果和浏览器本地代码模型。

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
- 浏览器虚拟 Bash 风格终端：`pwd`、`ls`、`cd`、`mkdir`、`touch`、`cat`、`echo`、`python`、`clear`、`help`
- 浏览器内的 Qwen3 0.6B ONNX 模型，支持代码对话和生成
- 代码解释、优化建议和测试辅助
- 深色主题与浅色主题

模型在首次使用时从公开模型仓库下载并缓存在浏览器中。推理在本地设备运行，提示和代码不会发送到推理 API，也不需要 API 密钥。支持 WebGPU 的设备会更快；其他浏览器会退回 WASM/CPU。低内存或较旧的移动设备可能无法加载模型，纯 CPU 推理也会比较慢。浏览器需能访问 esm.run 和 Hugging Face 来加载运行时与模型文件。

Bash 标签页是浏览器内的虚拟文件系统，不是主机 Shell。只允许列出的命令，不支持任意系统命令、管道或命令串联；文件保存在当前浏览器本地。

GitHub Pages 提供静态托管，不会部署 `server.py`；在线版不使用服务器端 Python 执行 API。Pyodide 核心运行时由 GitHub Actions 从 [Pyodide GitHub Release](https://github.com/pyodide/pyodide/releases/tag/0.27.7) 下载并随站点发布，遵循其 MPL-2.0 许可证。

`training/` 中另附从零初始化的 PyCraftGPT 实验训练代码；它与网站当前使用的开源 Qwen 模型不同，尚未训练，也不参与在线推理。

## 测试

```bash
python3 -m unittest discover -s tests -v
node --test tests/test_shell.mjs
```
