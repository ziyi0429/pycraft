# pycraft
在线 Python 编程与 AI 项目开发平台

PyCraft 是一个轻量级的在线 Python 工作台，包含代码编辑器、终端运行结果、本地项目助手和自研 AI 代码生成规则。

## 本地启动

```bash
python3 server.py
```

打开 `http://127.0.0.1:8000`。

## 功能

- Python 代码编辑与保存
- 在线运行 Python，并显示标准输出、错误和退出码
- 本地 AI 助手：生成待办应用、猜数字游戏、计算器等项目
- 代码解释、优化建议和测试辅助
- 深色主题与浅色主题

运行接口限制了单次代码长度、CPU 时间和文件大小，适合作为本地或私有部署的 MVP。

## 测试

```bash
python3 -m unittest discover -s tests -v
```
