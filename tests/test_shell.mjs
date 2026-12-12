import assert from "node:assert/strict";
import test from "node:test";

import { VirtualShell } from "../public/shell.mjs";

test("supports a basic virtual project workflow", () => {
  const shell = new VirtualShell();
  assert.equal(shell.execute("pwd").output, "/workspace");
  shell.execute("mkdir -p src");
  shell.execute('echo "print(42)" > src/main.py');
  assert.equal(shell.execute("ls").output, "src/");
  shell.execute("cd src");
  assert.equal(shell.execute("cat main.py").output, "print(42)\n");
  assert.deepEqual(shell.execute("python main.py").runPython, {
    path: "/workspace/src/main.py",
    code: "print(42)\n",
  });
});

test("persists the virtual filesystem", () => {
  const first = new VirtualShell();
  first.execute('echo "hello" > note.txt');
  const restored = new VirtualShell(first.snapshot());
  assert.equal(restored.execute("cat note.txt").output, "hello\n");
});

test("rejects host commands and shell chaining", () => {
  const shell = new VirtualShell();
  assert.throws(() => shell.execute("rm -rf /"), /命令不存在/);
  assert.throws(() => shell.execute("pwd; ls"), /不支持 shell 运算符/);
  assert.throws(() => shell.execute("echo ok | cat"), /不支持 shell 运算符/);
});

test("prevents paths from escaping the virtual workspace", () => {
  const shell = new VirtualShell();
  assert.equal(shell.resolve("../../etc/passwd"), "/workspace/etc/passwd");
});
