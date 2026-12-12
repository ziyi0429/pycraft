import argparse
import json
import random
from pathlib import Path

import torch
from torch.utils.data import DataLoader, Dataset

from .data import IGNORE_INDEX, PAD_ID, encode_example, load_jsonl
from .model import ModelConfig, PyCraftGPT


class EncodedDataset(Dataset):
    def __init__(self, examples: list[dict[str, str]], block_size: int):
        self.samples = [encode_example(row["prompt"], row["response"], block_size) for row in examples]

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, index: int) -> tuple[list[int], list[int]]:
        return self.samples[index]


def collate_batch(batch: list[tuple[list[int], list[int]]]) -> tuple[torch.Tensor, torch.Tensor]:
    max_length = max(len(input_ids) for input_ids, _ in batch)
    inputs = torch.full((len(batch), max_length), PAD_ID, dtype=torch.long)
    labels = torch.full((len(batch), max_length), IGNORE_INDEX, dtype=torch.long)
    for row, (input_ids, target_ids) in enumerate(batch):
        inputs[row, :len(input_ids)] = torch.tensor(input_ids, dtype=torch.long)
        labels[row, :len(target_ids)] = torch.tensor(target_ids, dtype=torch.long)
    return inputs, labels


@torch.no_grad()
def evaluate(model: PyCraftGPT, loader: DataLoader, device: torch.device) -> float:
    model.eval()
    losses = []
    for input_ids, labels in loader:
        _, loss = model(input_ids.to(device), labels.to(device))
        if loss is not None:
            losses.append(loss.item())
    return sum(losses) / len(losses)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train PyCraftGPT from random initialization.")
    parser.add_argument("--data", required=True, help="JSONL file with prompt and response fields")
    parser.add_argument("--output-dir", default="runs/pycraft-gpt")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--validation-fraction", type=float, default=0.05)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    parser.add_argument("--layers", type=int, default=6)
    parser.add_argument("--heads", type=int, default=6)
    parser.add_argument("--width", type=int, default=384)
    parser.add_argument("--block-size", type=int, default=512)
    args = parser.parse_args()

    if args.epochs < 1 or args.batch_size < 1:
        parser.error("epochs and batch-size must be positive")
    if not 0 < args.validation_fraction < 1:
        parser.error("validation-fraction must be between 0 and 1")
    if args.width % args.heads:
        parser.error("width must be divisible by heads")

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    examples = load_jsonl(args.data)
    if len(examples) < 2:
        parser.error("provide at least two examples for a train/validation split")
    random.shuffle(examples)
    validation_count = max(1, round(len(examples) * args.validation_fraction))
    validation_count = min(validation_count, len(examples) - 1)
    train_examples = examples[validation_count:]
    validation_examples = examples[:validation_count]

    config = ModelConfig(
        n_layer=args.layers,
        n_head=args.heads,
        d_model=args.width,
        block_size=args.block_size,
    )
    train_loader = DataLoader(
        EncodedDataset(train_examples, config.block_size),
        batch_size=args.batch_size,
        shuffle=True,
        collate_fn=collate_batch,
    )
    validation_loader = DataLoader(
        EncodedDataset(validation_examples, config.block_size),
        batch_size=args.batch_size,
        shuffle=False,
        collate_fn=collate_batch,
    )

    device = torch.device(args.device)
    model = PyCraftGPT(config).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.learning_rate)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "config.json").write_text(
        json.dumps(config.config_dict(), indent=2),
        encoding="utf-8",
    )

    best_loss = float("inf")
    for epoch in range(1, args.epochs + 1):
        model.train()
        train_losses = []
        for step, (input_ids, labels) in enumerate(train_loader, start=1):
            input_ids = input_ids.to(device)
            labels = labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            _, loss = model(input_ids, labels)
            if loss is None:
                raise RuntimeError("model did not return a training loss")
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
            optimizer.step()
            train_losses.append(loss.item())
            print(f"epoch {epoch}/{args.epochs} step {step}/{len(train_loader)} loss {loss.item():.4f}")

        validation_loss = evaluate(model, validation_loader, device)
        mean_train_loss = sum(train_losses) / len(train_losses)
        print(f"epoch {epoch}: train_loss={mean_train_loss:.4f} validation_loss={validation_loss:.4f}")
        if validation_loss < best_loss:
            best_loss = validation_loss
            torch.save(model.state_dict(), output_dir / "model.pt")

    print(f"Best checkpoint saved to {output_dir} (validation loss {best_loss:.4f}).")


if __name__ == "__main__":
    main()
