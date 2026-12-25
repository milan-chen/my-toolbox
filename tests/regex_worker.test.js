// regex-worker.js 行为测试：用 vm 模拟 Worker 全局环境（importScripts + self.postMessage）。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.join(__dirname, "..", "dist", "chrome-extension");

// 模拟 Worker 的 importScripts：按 worker 里写的相对路径从产物目录加载脚本到同一个上下文
function createWorkerContext(posted) {
  const context = {
    console,
    importScripts: (...files) => {
      for (const file of files) {
        vm.runInContext(fs.readFileSync(path.join(EXT_DIR, file), "utf8"), context, { filename: file });
      }
    },
    self: {
      postMessage: (message) => posted.push(message)
    }
  };
  vm.createContext(context);
  const workerCode = fs.readFileSync(path.join(EXT_DIR, "regex-worker.js"), "utf8");
  vm.runInContext(workerCode, context, { filename: "regex-worker.js" });
  return context;
}

test("regex-worker 调用 ToolsCore 并把结果回传", () => {
  const posted = [];
  const context = createWorkerContext(posted);

  context.self.onmessage({
    data: {
      id: 7,
      text: "a12 b34",
      options: { mode: "extract", pattern: "\\d+", flags: "g" }
    }
  });

  assert.equal(posted.length, 1);
  assert.equal(posted[0].id, 7);
  assert.equal(posted[0].result.ok, true);
  assert.equal(posted[0].result.output, "12\n34");
});

test("regex-worker 遇到异常也返回结构化错误", () => {
  const posted = [];
  const context = createWorkerContext(posted);

  context.self.onmessage({
    data: {
      id: 8,
      text: "abc",
      options: { mode: "extract", pattern: "(", flags: "g" }
    }
  });

  assert.equal(posted.length, 1);
  assert.equal(posted[0].id, 8);
  assert.equal(posted[0].result.ok, false);
  assert.equal(posted[0].result.error, "INVALID_REGEX");
});
