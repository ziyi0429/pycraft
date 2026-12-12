import argparse
import json

import torch

from .data import ASSISTANT_ID, BOS_ID, EOS_ID, PAD_ID, USER_ID, decode_bytes, encode_prompt
from .model import ModelConfig, PyCraftGPT


def generate(
    model: PyCraftGPT,
    prompt: str,
    device: torch.device,
    max_new_tokens: int,
    temperature: float,
) -> str:
    token_ids = encode_prompt(prompt, model.config.block_size)
    generated = []
    model.eval()
    with torch.inference_mode():
        for _ in range(max_new_tokens):
            context = token_ids[-model.config.block_size:]
            input_ids = torch.tensor([context], dtype=torch.long, device=device)
            logits, _ = model(input_ids)
            next_logits = logits[0, -1].float()
            for token_id in (BOS_ID, USER_ID, ASSISTANT_ID, PAD_ID):
                next_logits[token_id] = float("-inf")
            if temperature <= 0:
                next_token = int(next_logits.argmax().item())
            else:
                probabilities = torch.softmax(next_logits / temperature, dim=-1)
                next_token = int(torch.multinomial(probabilities, num_samples=1).item())
            if next_token == EOS_ID:
                break
            generated.append(next_token)
            token_ids.append(next_token)
    return decode_bytes(generated)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run a locally trained PyCraftGPT checkpoint.")
    parser.add_argument("--checkpoint-dir", required=True)
    parser.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    parser.add_argument("--max-new-tokens", type=int, default=512)
    parser.add_argument("--temperature", type=float, default=0.7)
    parser.add_argument("prompt", nargs="?", help="Prompt text; omit to read one line from stdin")
    args = parser.parse_args()
    if args.max_new_tokens < 1 or args.temperature < 0:
        parser.error("max-new-tokens must be positive and temperature must not be negative")

    checkpoint_dir = args.checkpoint_dir
    with open(f"{checkpoint_dir}/config.json", encoding="utf-8") as config_file:
        config = ModelConfig(**json.load(config_file))
    device = torch.device(args.device)
    model = PyCraftGPT(config).to(device)
    model.load_state_dict(
        torch.load(f"{checkpoint_dir}/model.pt", map_location=device, weights_only=True)
    )
    prompt = args.prompt if args.prompt is not None else input("项目需求> ")
    print(generate(model, prompt, device, args.max_new_tokens, args.temperature))


if __name__ == "__main__":
    main()
