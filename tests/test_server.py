import json
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class ServerSmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.process = subprocess.Popen(
            ["python3", "server.py"],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        import time
        time.sleep(0.5)

    @classmethod
    def tearDownClass(cls):
        cls.process.terminate()
        cls.process.wait(timeout=5)

    def post(self, path, payload):
        import urllib.request
        request = urllib.request.Request(
            f"http://127.0.0.1:8000{path}",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, json.load(response)

    def test_run_python_code(self):
        status, result = self.post("/api/run", {"code": "print('hello pycraft')"})
        self.assertEqual(status, 200)
        self.assertEqual(result["stdout"], "hello pycraft\n")
        self.assertEqual(result["exitCode"], 0)

    def test_ai_generates_calculator(self):
        status, result = self.post("/api/ai", {"prompt": "创建计算器", "code": ""})
        self.assertEqual(status, 200)
        self.assertIn("def calculate", result["code"])


if __name__ == "__main__":
    unittest.main()
