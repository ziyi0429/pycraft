import json
from pathlib import Path


BYTE_VOCAB_SIZE = 256
BOS_ID = 256
USER_ID = 257
ASSISTANT_ID = 258
EOS_ID = 259
PAD_ID = 260
VOCAB_SIZE = 261
IGNORE_INDEX = -100


def load_jsonl(path: str | Path) -> list[dict[str, str]]:
    examples = []
    with Path(path).open(encoding="utf-8") as source:
        for line_number, line in enumerate(source, start=1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as error:
                raise ValueError(f"{path}:{line_number}: invalid JSON: {error.msg}") from error
            if not isinstance(row, dict):
                raise ValueError(f"{path}:{line_number}: expected an object")
            prompt = row.get("prompt")
            response = row.get("response")
            if not isinstance(prompt, str) or not isinstance(response, str) or not response.strip():
                raise ValueError(f"{path}:{line_number}: expected non-empty string fields prompt and response")
            examples.append({"prompt": prompt, "response": response})
    if not examples:
        raise ValueError(f"{path}: no training examples found")
    return examples


def encode_prompt(prompt: str, block_size: int) -> list[int]:
    if block_size < 4:
        raise ValueError("block_size must be at least 4")
    prompt_bytes = list(prompt.encode("utf-8"))
    prompt_bytes = prompt_bytes[-(block_size - 3):]
    return [BOS_ID, USER_ID, *prompt_bytes, ASSISTANT_ID]


def encode_example(prompt: str, response: str, block_size: int) -> tuple[list[int], list[int]]:
    if block_size < 4:
        raise ValueError("block_size must be at least 4")
    response_bytes = list(response.encode("utf-8"))
    if not response_bytes:
        raise ValueError("response must not be empty")

    content_limit = block_size - 3
    response_bytes = response_bytes[:content_limit]
    prompt_limit = content_limit - len(response_bytes)
    prompt_bytes = list(prompt.encode("utf-8"))[-prompt_limit:] if prompt_limit else []

    response_start = 2 + len(prompt_bytes) + 1
    token_ids = [BOS_ID, USER_ID, *prompt_bytes, ASSISTANT_ID, *response_bytes, EOS_ID]
    input_ids = token_ids[:-1]
    labels = token_ids[1:]
    labels[:response_start - 1] = [IGNORE_INDEX] * (response_start - 1)
    return input_ids, labels


def decode_bytes(token_ids: list[int]) -> str:
    content = bytes(token_id for token_id in token_ids if 0 <= token_id < BYTE_VOCAB_SIZE)
    return content.decode("utf-8", errors="replace")
