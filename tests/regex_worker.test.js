// regex-worker.js 行为测试：用 vm 模拟 Worker 全局环境（importScripts + self.postMessage）。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.join(__dirname, "..", "dist", "chrome-extension");

test("regex-worker 调用 ToolsCore 并把结果回传", () => {
  const coreCode = fs.readFileSync(path.join(EXT_DIR, "tools-core.js"), "utf8");
  const workerCode = fs.readFileSync(path.join(EXT_DIR, "regex-worker.js"), "utf8");
  const posted = [];
  const context = {
    console,
    importScripts: (file) => {
      assert.equal(file, "tools-core.js");
      vm.runInContext(coreCode, context);
    },
    self: {
      postMessage: (message) => posted.push(message)
    }
  };
  vm.createContext(context);
  vm.runInContext(workerCode, context);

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
  const coreCode = fs.readFileSync(path.join(EXT_DIR, "tools-core.js"), "utf8");
  const workerCode = fs.readFileSync(path.join(EXT_DIR, "regex-worker.js"), "utf8");
  const posted = [];
  const context = {
    console,
    importScripts: (file) => vm.runInContext(coreCode, context),
    self: { postMessage: (message) => posted.push(message) }
  };
  vm.createContext(context);
  vm.runInContext(workerCode, context);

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
