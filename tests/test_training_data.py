import unittest

from training.data import (
    ASSISTANT_ID,
    EOS_ID,
    IGNORE_INDEX,
    encode_example,
    encode_prompt,
)


class TrainingDataTests(unittest.TestCase):
    def test_loss_only_covers_response(self):
        inputs, labels = encode_example("p", "x", block_size=16)
        response_input_index = inputs.index(ASSISTANT_ID)
        self.assertTrue(all(label == IGNORE_INDEX for label in labels[:response_input_index]))
        self.assertEqual(labels[response_input_index], ord("x"))
        self.assertEqual(labels[-1], EOS_ID)

    def test_prompt_and_examples_fit_context(self):
        self.assertLessEqual(len(encode_prompt("你好" * 20, block_size=12)), 12)
        inputs, labels = encode_example("prompt", "response", block_size=12)
        self.assertLessEqual(len(inputs), 12)
        self.assertEqual(len(inputs), len(labels))


if __name__ == "__main__":
    unittest.main()
