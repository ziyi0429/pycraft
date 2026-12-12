# PyCraftGPT 训练起步

这是一个从随机初始化开始训练的字节级因果 Transformer，不下载或加载任何预训练模型权重，也不调用外部 AI。它是一个独立的实验训练项目；网站目前使用 Transformers.js 在浏览器本地运行的 Qwen3 0.6B ONNX 模型。

## 当前实验规模

默认网络为 6 层、384 维、512 字节上下文，约 11M 参数。它用于验证数据、训练和推理流水线，不足以成为有实用编程能力的模型。把模型做大并不会自动带来能力：还需要大量高质量、许可清晰且去重的数据，以及远超当前开发环境的 GPU 训练时间。

当前开发环境没有 GPU，不能在这里完成训练。默认 11M 参数实验建议使用至少 16 GB 显存的 NVIDIA GPU；扩大到有明显编程能力的模型，需要重新估算多卡训练、数据规模和费用。

## 数据格式

准备 UTF-8 JSONL 文件，每行一条指令和回答：

```json
{"prompt":"写一个判断偶数的 Python 函数","response":"def is_even(value: int) -> bool:\n    return value % 2 == 0"}
```

不要收集来源或授权不清楚的代码。记录每个数据源的许可证和来源，去重并按项目分组切分训练/验证集；排除密钥、个人信息和无许可证数据。仓库不附带外部训练语料。

## 训练与推理

在安装了合适 CUDA 驱动的 GPU 机器上，先按 PyTorch 官网针对该机器生成的命令安装 CUDA 版本 PyTorch，再安装其余依赖：

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r training/requirements.txt
python -m training.train --data /path/to/licensed-data.jsonl --output-dir runs/pycraft-gpt
python -m training.chat --checkpoint-dir runs/pycraft-gpt "写一个 Python 计算器"
```

模型权重和配置保存在输出目录。请先用小型、可授权的数据验证流程，再扩大数据和模型规模；微型样本上的低损失不代表具备泛化能力。

## 部署限制

GitHub Pages 只能托管静态文件。它不会运行这个 PyTorch 模型，也不能安全地承担多人模型推理。训练后还需要单独决定推理部署方式（例如受控的自有 GPU 服务）；网站当前的本地 Qwen 模型与此训练项目无关。
