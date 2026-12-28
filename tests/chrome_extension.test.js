// Chrome 扩展构建产物与 background.js 行为测试（用 vm + 假 chrome API，不启动浏览器）。
// 运行前先执行 python3 build.py 生成 dist/chrome-extension/。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.join(__dirname, "..", "dist", "chrome-extension");

function createChromeMock(selectionResult) {
  const listeners = {};
  const createdTabs = [];
  const session = {};
  const createdMenus = [];
  const executeCalls = [];
  const chrome = {
    action: {
      onClicked: {
        addListener: (fn) => {
          listeners.actionClicked = fn;
        }
      }
    },
    contextMenus: {
      removeAll: (cb) => cb(),
      create: (item) => createdMenus.push(item),
      onClicked: {
        addListener: (fn) => {
          listeners.menuClicked = fn;
        }
      }
    },
    runtime: {
      onInstalled: {
        addListener: (fn) => {
          listeners.installed = fn;
        }
      },
      onStartup: {
        addListener: (fn) => {
          listeners.startup = fn;
        }
      },
      getURL: (file) => `chrome-extension://test-id/${file}`
    },
    tabs: {
      create: async (options) => {
        createdTabs.push(options);
      }
    },
    scripting: {
      executeScript: async (options) => {
        executeCalls.push(options);
        return [{ result: selectionResult }];
      }
    },
    storage: {
      session: {
        set: async (obj) => Object.assign(session, obj),
        get: async (keys) => {
          const out = {};
          for (const key of keys) {
            if (key in session) out[key] = session[key];
          }
          return out;
        },
        remove: async (key) => {
          delete session[key];
        }
      }
    }
  };
  return { chrome, listeners, createdTabs, session, createdMenus, executeCalls };
}

function loadBackground(selectionResult) {
  const code = fs.readFileSync(path.join(EXT_DIR, "background.js"), "utf8");
  const mock = createChromeMock(selectionResult);
  vm.runInNewContext(code, { chrome: mock.chrome, console }, { filename: "background.js" });
  return mock;
}

test("manifest：点击图标不弹 popup，由 background 打开新标签页", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.action.default_popup, undefined);
  assert.ok(manifest.action.default_title);
  assert.equal(manifest.background.service_worker, "background.js");
  for (const perm of ["storage", "activeTab", "scripting", "contextMenus", "clipboardWrite"]) {
    assert.ok(manifest.permissions.includes(perm), `缺少权限 ${perm}`);
  }
  for (const file of [
    "app.html",
    "app.css",
    "app.js",
    "background.js",
    "core.js",
    "tools-core/shared.js",
    "tools-core/sql-in.js",
    "tools-core/sort.js",
    "tools-core/regex.js",
    "tools-core/text-codec.js",
    "tools-core/hash.js",
    "tools-core/timestamp.js",
    "tools-core/json.js",
    "tools-core/template.js",
    "tools-core/diff.js",
    "tools-core/csv-json.js",
    "tools-core/sql-format.js",
    "tools-core/cron.js",
    "tools/split-tool.js",
    "tools/sql-in-tool.js",
    "tools/sql-format-tool.js",
    "tools/sort-tool.js",
    "regex-worker.js",
    "tools/regex-tool.js",
    "tools/text-codec-tool.js",
    "tools/hash-tool.js",
    "tools/timestamp-tool.js",
    "tools/json-tool.js",
    "tools/template-tool.js",
    "tools/diff-tool.js",
    "tools/csv-json-tool.js",
    "tools/cron-tool.js"
  ]) {
    assert.ok(fs.existsSync(path.join(EXT_DIR, file)), `缺少文件 ${file}`);
  }
});

test("点击扩展图标：读取选区、写入 session、在新标签页打开 app.html", async () => {
  const mock = loadBackground("a,b,c");
  assert.equal(typeof mock.listeners.actionClicked, "function");

  await mock.listeners.actionClicked({ id: 7 });

  assert.equal(mock.executeCalls.length, 1);
  assert.equal(mock.executeCalls[0].target.tabId, 7);
  assert.equal(mock.session.pendingText, "a,b,c");
  assert.equal(mock.createdTabs.length, 1);
  assert.equal(mock.createdTabs[0].url, "chrome-extension://test-id/app.html");
});

test("点击扩展图标但没有选区：清掉旧 pendingText 并仍然打开新标签页", async () => {
  const mock = loadBackground("");
  mock.session.pendingText = "旧文本";

  await mock.listeners.actionClicked({ id: 9 });

  assert.equal(mock.session.pendingText, undefined);
  assert.equal(mock.createdTabs.length, 1);
});

test("右键菜单：注册选中文本菜单，点击后带入文本并打开新标签页", async () => {
  const mock = loadBackground("");
  mock.listeners.installed();
  assert.equal(mock.createdMenus.length, 1);
  assert.equal(mock.createdMenus[0].contexts[0], "selection");

  await mock.listeners.menuClicked({
    menuItemId: mock.createdMenus[0].id,
    selectionText: "x,y,z"
  });

  assert.equal(mock.session.pendingText, "x,y,z");
  assert.equal(mock.createdTabs.length, 1);
  assert.equal(mock.createdTabs[0].url, "chrome-extension://test-id/app.html");
});
