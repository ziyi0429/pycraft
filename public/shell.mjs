const ROOT = "/workspace";

function tokenize(line) {
  const tokens = [];
  let token = "";
  let quote = null;
  let started = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote) {
      if (character === quote) {
        quote = null;
      } else if (character === "\\" && quote === '"' && index + 1 < line.length) {
        token += line[++index];
      } else {
        token += character;
      }
      continue;
    }

    if (character === "'" || character === '"') {
      quote = character;
      started = true;
    } else if (/\s/.test(character)) {
      if (started) tokens.push(token);
      token = "";
      started = false;
    } else if (character === ">") {
      if (started) tokens.push(token);
      tokens.push(character);
      token = "";
      started = false;
    } else if (";|&<$`()".includes(character)) {
      throw new Error(`不支持 shell 运算符“${character}”；这里只运行安全的单条命令`);
    } else {
      token += character;
      started = true;
    }
  }

  if (quote) throw new Error("引号没有闭合");
  if (started) tokens.push(token);
  return tokens;
}

export class VirtualShell {
  constructor(snapshot) {
    this.cwd = ROOT;
    this.directories = new Set([ROOT]);
    this.files = new Map();
    if (snapshot && typeof snapshot === "object") {
      for (const directory of snapshot.directories || []) {
        try {
          this.directories.add(this.resolve(directory));
        } catch {
          // Ignore invalid paths from an old or edited local-storage snapshot.
        }
      }
      for (const [path, content] of Object.entries(snapshot.files || {})) {
        if (typeof content !== "string") continue;
        try {
          const resolved = this.resolve(path);
          if (resolved !== ROOT && this.parentExists(resolved)) this.files.set(resolved, content);
        } catch {
          // Ignore invalid paths from an old or edited local-storage snapshot.
        }
      }
    }
    if (!this.directories.has(this.cwd)) this.directories.add(this.cwd);
  }

  snapshot() {
    return {
      directories: [...this.directories],
      files: Object.fromEntries(this.files),
    };
  }

  resolve(input = ".") {
    const value = input === "~" ? ROOT : input;
    const base = value.startsWith("/") ? [] : this.cwd.split("/").filter(Boolean);
    const parts = value.startsWith("/") ? value.split("/").filter(Boolean) : [...base, ...value.split("/")];
    const normalized = [];
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (normalized.length > 1) normalized.pop();
        continue;
      }
      normalized.push(part);
    }
    if (normalized[0] !== "workspace") normalized.unshift("workspace");
    return `/${normalized.join("/")}`;
  }

  parentExists(path) {
    const parent = path.slice(0, path.lastIndexOf("/")) || ROOT;
    return this.directories.has(parent);
  }

  ensureFile(path, content = "") {
    const resolved = this.resolve(path);
    if (resolved === ROOT || this.directories.has(resolved)) {
      throw new Error(`不是文件：${path}`);
    }
    if (!this.parentExists(resolved)) throw new Error(`目录不存在：${path}`);
    this.files.set(resolved, content);
  }

  prompt() {
    return this.cwd === ROOT ? "~/workspace $" : `~${this.cwd.slice(ROOT.length)} $`;
  }

  list(path = ".") {
    const target = this.resolve(path);
    if (this.files.has(target)) return target.split("/").at(-1);
    if (!this.directories.has(target)) throw new Error(`路径不存在：${path}`);

    const prefix = `${target}/`;
    const entries = new Map();
    for (const directory of this.directories) {
      if (!directory.startsWith(prefix)) continue;
      const remainder = directory.slice(prefix.length);
      if (remainder && !remainder.includes("/")) entries.set(remainder, true);
    }
    for (const file of this.files.keys()) {
      if (!file.startsWith(prefix)) continue;
      const remainder = file.slice(prefix.length);
      if (remainder && !remainder.includes("/")) entries.set(remainder, false);
    }
    return [...entries].sort(([left], [right]) => left.localeCompare(right))
      .map(([name, isDirectory]) => `${name}${isDirectory ? "/" : ""}`).join("  ");
  }

  execute(line) {
    const tokens = tokenize(line.trim());
    if (!tokens.length) return { output: "" };

    const [command, ...args] = tokens;
    switch (command) {
      case "help":
        return {
          output: [
            "支持的命令：pwd, ls [目录], cd [目录], mkdir [-p] 目录, touch 文件,",
            "cat 文件..., echo 文本 [> 文件], python [文件.py], python -c \"代码\", clear, help",
            "终端运行在浏览器虚拟文件系统中，不支持管道、命令串联或系统命令。",
          ].join("\n"),
        };
      case "pwd":
        if (args.length) throw new Error("pwd 不接受参数");
        return { output: this.cwd };
      case "ls":
        if (args.length > 1) throw new Error("用法：ls [目录]");
        return { output: this.list(args[0] || ".") };
      case "cd": {
        if (args.length > 1) throw new Error("用法：cd [目录]");
        const target = this.resolve(args[0] || ROOT);
        if (!this.directories.has(target)) throw new Error(`目录不存在：${args[0]}`);
        this.cwd = target;
        return { output: "" };
      }
      case "mkdir": {
        let recursive = false;
        const paths = args.filter((argument) => {
          if (argument === "-p") {
            recursive = true;
            return false;
          }
          return true;
        });
        if (!paths.length) throw new Error("用法：mkdir [-p] 目录");
        for (const path of paths) {
          const target = this.resolve(path);
          if (this.files.has(target)) throw new Error(`文件已存在：${path}`);
          if (this.directories.has(target)) {
            if (!recursive) throw new Error(`目录已存在：${path}`);
            continue;
          }
          const missing = [];
          let current = target;
          while (!this.directories.has(current)) {
            missing.unshift(current);
            current = current.slice(0, current.lastIndexOf("/")) || ROOT;
          }
          if (!recursive && missing.length > 1) throw new Error(`父目录不存在：${path}`);
          for (const directory of missing) this.directories.add(directory);
        }
        return { output: "" };
      }
      case "touch":
        if (!args.length) throw new Error("用法：touch 文件...");
        for (const path of args) {
          const target = this.resolve(path);
          if (this.directories.has(target)) throw new Error(`是一个目录：${path}`);
          if (!this.parentExists(target)) throw new Error(`父目录不存在：${path}`);
          if (!this.files.has(target)) this.files.set(target, "");
        }
        return { output: "" };
      case "cat":
        if (!args.length) throw new Error("用法：cat 文件...");
        return {
          output: args.map((path) => {
            const target = this.resolve(path);
            if (!this.files.has(target)) throw new Error(`文件不存在：${path}`);
            return this.files.get(target);
          }).join("\n"),
        };
      case "echo": {
        const redirectAt = args.indexOf(">");
        if (redirectAt !== -1 && (redirectAt !== args.length - 2 || args.lastIndexOf(">") !== redirectAt)) {
          throw new Error("用法：echo 文本 > 文件");
        }
        const text = (redirectAt === -1 ? args : args.slice(0, redirectAt)).join(" ");
        if (redirectAt === -1) return { output: text };
        const target = this.resolve(args.at(-1));
        if (!this.parentExists(target) || this.directories.has(target)) {
          throw new Error(`无法写入文件：${args.at(-1)}`);
        }
        this.files.set(target, `${text}\n`);
        return { output: "" };
      }
      case "python":
      case "python3": {
        if (args[0] === "-c") {
          if (args.length < 2) throw new Error('用法：python -c "代码"');
          return { runPython: { path: "-c", code: args.slice(1).join(" ") } };
        }
        if (args.length > 1) throw new Error("用法：python [文件.py]");
        const path = args[0] || "main.py";
        const target = this.resolve(path);
        if (!this.files.has(target)) throw new Error(`Python 文件不存在：${path}`);
        return { runPython: { path: target, code: this.files.get(target) } };
      }
      case "clear":
        if (args.length) throw new Error("clear 不接受参数");
        return { clear: true, output: "" };
      default:
        throw new Error(`命令不存在：${command}（输入 help 查看支持的命令）`);
    }
  }
}
