/*
 * 我的工具箱 · 页面壳逻辑。
 *
 * 职责划分：
 * - 页面壳（本文件）：工具切换 tab / hash / 上次使用、共享输入与结果、统计、
 *   复制/保存、打开文件/拖拽、本地持久化、toast/提示。
 * - 小工具（src/tools/*.js）：通过 globalThis.Toolbox.tools 注册，
 *   提供 mount(container, shell, state) 与计算逻辑；共享同一份输入文本，
 *   所以切工具就能把上一个工具的结果接着用（最轻量的“流水线”）。
 * 所有数据只在本机处理，不发起网络请求。
 */
(function () {
  "use strict";

  const Core = globalThis.SplitCore;
  const tools = (globalThis.Toolbox && globalThis.Toolbox.tools) || [];
  const STORAGE_INPUT = "splitToolInput";
  const STORAGE_INPUT_RIGHT = "splitToolInputRight";
  const STORAGE_TOOL_STATES = "toolboxToolStates";
  const STORAGE_ACTIVE_TOOL = "toolboxActiveTool";
  const SESSION_PENDING = "pendingText";
  const MAX_PERSISTED_INPUT = 1024 * 1024; // 超过 1MB 的输入不写 storage，避免拖慢浏览器

  const $ = (id) => document.getElementById(id);
  const el = {
    toolTabs: $("toolTabs"),
    toolControls: $("toolControls"),
    editors: $("editors"),
    inputTitle: $("inputTitle"),
    outputTitle: $("outputTitle"),
    loadFile: $("loadFile"),
    fileInput: $("fileInput"),
    loadFile2: $("loadFile2"),
    fileInput2: $("fileInput2"),
    clear: $("clear"),
    hint: $("hint"),
    input: $("input"),
    input2Pane: $("input2Pane"),
    input2Title: $("input2Title"),
    input2: $("input2"),
    output: $("output"),
    outputPane: $("outputPane"),
    diffView: $("diffView"),
    inputStat: $("inputStat"),
    input2Stat: $("input2Stat"),
    outputStat: $("outputStat"),
    copy: $("copy"),
    save: $("save"),
    toast: $("toast")
  };

  const hasExtensionStorage =
    typeof chrome !== "undefined" &&
    !!chrome.storage &&
    !!chrome.storage.local &&
    typeof chrome.runtime !== "undefined" &&
    !!chrome.runtime.id;

  let activeToolId = null;
  let activeInstance = null;
  let toolStates = {};
  let toastTimer = null;
  let inputPersistTimer = null;

  /* ---------------- 通用 UI 辅助 ---------------- */

  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("show");
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      el.toast.classList.remove("show");
    }, 1600);
  }

  function setHint(message) {
    el.hint.textContent = message || "";
  }

  function formatStats(text) {
    if (!text) {
      return "";
    }
    const stats = Core.countStats(text);
    return `${stats.lines} 行 · ${stats.chars} 字符`;
  }

  function updateStats() {
    el.inputStat.textContent = formatStats(el.input.value);
    el.input2Stat.textContent = el.input2Pane.hidden ? "" : formatStats(el.input2.value);
    el.outputStat.textContent = formatStats(el.output.value);
  }

  let computeSeq = 0;

  function applyComputeResult(result) {
    const res = result || {};
    el.output.value = typeof res.output === "string" ? res.output : "";
    setHint(res.hint || "");
    // 工具可以提供 renderOutput 做可视化输出（文本对比的彩色 diff）；
    // 此时 output textarea 仍保存纯文本，复制/保存读的是它
    const custom = Boolean(activeInstance && typeof activeInstance.renderOutput === "function");
    el.output.hidden = custom;
    el.diffView.hidden = !custom;
    if (custom) {
      activeInstance.renderOutput(el.diffView, res);
    } else {
      el.diffView.innerHTML = "";
    }
    updateStats();
  }

  function resetOutputView() {
    el.output.hidden = false;
    el.diffView.hidden = true;
    el.diffView.innerHTML = "";
  }

  // compute 可以同步返回，也可以返回 Promise（正则工具把匹配放进 Web Worker 并带超时）；
  // computeSeq 用来丢弃用户继续输入/切换工具后到达的过期异步结果。
  function recompute() {
    if (!activeInstance) {
      return;
    }
    const seq = ++computeSeq;
    let result;
    try {
      result = activeInstance.compute(el.input.value, el.input2.value);
    } catch (err) {
      result = { output: "", hint: "计算出错：" + (err && err.message ? err.message : String(err)) };
    }
    if (result && typeof result.then === "function") {
      result
        .then((resolved) => {
          if (seq !== computeSeq) {
            return;
          }
          applyComputeResult(resolved);
        })
        .catch((err) => {
          if (seq !== computeSeq) {
            return;
          }
          applyComputeResult({ output: "", hint: "计算出错：" + (err && err.message ? err.message : String(err)) });
        });
      return;
    }
    applyComputeResult(result);
  }

  /* ---------------- 本地持久化（仅在本机浏览器里） ---------------- */

  async function storageGet(keys) {
    try {
      if (hasExtensionStorage) {
        return (await chrome.storage.local.get(keys)) || {};
      }
      const out = {};
      if (typeof localStorage !== "undefined") {
        for (const key of keys) {
          try {
            const raw = localStorage.getItem(key);
            if (raw !== null) {
              out[key] = JSON.parse(raw);
            }
          } catch {
            // 单个 key 损坏时忽略
          }
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  async function storageSet(key, value) {
    try {
      if (hasExtensionStorage) {
        await chrome.storage.local.set({ [key]: value });
      } else if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch {
      // 存储不可用或配额满时忽略
    }
  }

  function persistInputNow() {
    if (inputPersistTimer) {
      clearTimeout(inputPersistTimer);
      inputPersistTimer = null;
    }
    if (el.input.value.length <= MAX_PERSISTED_INPUT) {
      storageSet(STORAGE_INPUT, el.input.value);
    }
    if (el.input2.value.length <= MAX_PERSISTED_INPUT) {
      storageSet(STORAGE_INPUT_RIGHT, el.input2.value);
    }
  }

  function persistInputSoon() {
    if (inputPersistTimer) {
      clearTimeout(inputPersistTimer);
    }
    inputPersistTimer = setTimeout(persistInputNow, 300);
  }

  async function consumePendingText() {
    if (!hasExtensionStorage || !chrome.storage.session) {
      return "";
    }
    try {
      const stored = await chrome.storage.session.get([SESSION_PENDING]);
      const pending = stored && typeof stored[SESSION_PENDING] === "string" ? stored[SESSION_PENDING] : "";
      await chrome.storage.session.remove(SESSION_PENDING);
      return pending;
    } catch {
      return "";
    }
  }

  function saveToolState() {
    if (!activeToolId || !activeInstance) {
      return;
    }
    toolStates[activeToolId] = activeInstance.getState();
    storageSet(STORAGE_TOOL_STATES, toolStates);
  }

  /* ---------------- 工具切换 ---------------- */

  function renderTabs() {
    el.toolTabs.innerHTML = "";
    for (const tool of tools) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tool-tab";
      button.dataset.toolId = tool.id;
      button.textContent = tool.label;
      button.setAttribute("role", "tab");
      button.addEventListener("click", () => activateTool(tool.id));
      el.toolTabs.appendChild(button);
    }
  }

  function activateTool(id, options) {
    const opts = options || {};
    const tool = tools.find((item) => item.id === id) || tools[0];
    if (!tool) {
      return;
    }
    if (!opts.force && activeToolId === tool.id && activeInstance) {
      return;
    }

    // 先保存当前工具状态并清理旧工具资源；输入文本是所有工具共享的，不清空
    if (activeToolId && activeInstance) {
      toolStates[activeToolId] = activeInstance.getState();
      if (typeof activeInstance.unmount === "function") {
        activeInstance.unmount();
      }
    }

    activeToolId = tool.id;
    for (const button of el.toolTabs.querySelectorAll(".tool-tab")) {
      const isActive = button.dataset.toolId === tool.id;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-selected", isActive ? "true" : "false");
    }

    const dualInput = Boolean(tool.dualInput);
    el.editors.classList.toggle("diff-layout", dualInput);
    el.input2Pane.hidden = !dualInput;
    const labels = tool.labels || {};
    el.inputTitle.textContent = labels.input || "输入";
    el.input2Title.textContent = labels.input2 || "新文本";
    el.outputTitle.textContent = labels.output || "结果";

    el.input.placeholder = tool.placeholders ? tool.placeholders.input || "" : "";
    el.input2.placeholder = tool.placeholders ? tool.placeholders.input2 || "" : "";
    el.output.placeholder = tool.placeholders ? tool.placeholders.output || "" : "";
    el.toolControls.innerHTML = "";
    resetOutputView();

    const initialState = Object.assign({}, tool.defaultState || {}, toolStates[tool.id] || {});
    activeInstance = tool.mount(el.toolControls, shell, initialState);

    // 记住“上次使用的工具”并同步到 hash，方便直接收藏 #sql-in 之类的地址
    if (location.hash !== `#${tool.id}`) {
      try {
        history.replaceState(null, "", `#${tool.id}`);
      } catch {
        // file:// 等特殊环境下 replaceState 可能被拒绝，不影响功能
      }
    }
    storageSet(STORAGE_ACTIVE_TOOL, tool.id);
    storageSet(STORAGE_TOOL_STATES, toolStates);
    recompute();
  }

  /* ---------------- 文件读取 / 保存 ---------------- */

  function isLikelyTextFile(file) {
    if (!file) {
      return false;
    }
    if (file.type && file.type.startsWith("text/")) {
      return true;
    }
    if (!file.type) {
      return true;
    }
    return /\.(txt|csv|tsv|log|json|xml|md|ya?ml|properties|sql)$/i.test(file.name || "");
  }

  async function loadTextFile(file, target) {
    if (!isLikelyTextFile(file)) {
      toast("请选择文本类型文件");
      return;
    }
    try {
      const text = await file.text();
      const textarea = target === "input2" ? el.input2 : el.input;
      textarea.value = text;
      recompute();
      persistInputSoon();
      toast("文件读取完成");
    } catch {
      toast("文件读取失败");
    }
  }

  function saveOutput() {
    const text = el.output.value;
    if (!text.trim()) {
      toast("暂无数据");
      return;
    }
    // 与原站点一致：导出时把换行转成 CRLF
    const blob = new Blob([text.replace(/\n/g, "\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = `my-split-${stamp}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("已保存");
  }

  async function copyOutput() {
    const text = el.output.value;
    if (!text.trim()) {
      toast("暂无数据");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("已复制");
      return;
    } catch {
      // 某些受保护页面里 Clipboard API 会被拒绝，退回 execCommand
    }
    try {
      el.output.focus();
      el.output.select();
      const ok = document.execCommand("copy");
      el.output.setSelectionRange(0, 0);
      toast(ok ? "已复制" : "复制失败，请手动复制");
    } catch {
      toast("复制失败，请手动复制");
    }
  }

  /* ---------------- 共享事件绑定 ---------------- */

  function bindTextareaInput(textarea) {
    textarea.addEventListener("input", () => {
      recompute();
      persistInputSoon();
    });
  }

  // 文件按钮 + 拖拽文件：文本对比有两个输入框，所以按目标抽成可复用绑定
  function bindFileControls(button, fileInput, textarea, target) {
    button.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      if (file) {
        await loadTextFile(file, target);
      }
      fileInput.value = "";
    });

    // 只有拖入文件时才接管；拖入普通文本保留 textarea 的默认插入行为
    textarea.addEventListener("dragover", (event) => {
      const hasFiles = event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files");
      if (hasFiles) {
        event.preventDefault();
        textarea.classList.add("drag-over");
      }
    });
    textarea.addEventListener("dragleave", () => textarea.classList.remove("drag-over"));
    textarea.addEventListener("drop", async (event) => {
      textarea.classList.remove("drag-over");
      const files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length > 0) {
        event.preventDefault();
        await loadTextFile(files[0], target);
      }
    });
  }

  function bindSharedEvents() {
    bindTextareaInput(el.input);
    bindTextareaInput(el.input2);

    el.clear.addEventListener("click", () => {
      el.input.value = "";
      el.input2.value = "";
      recompute(); // 同时递增 computeSeq，丢弃可能还在路上的异步计算结果
      persistInputSoon();
      el.input.focus();
      toast("已清空");
    });

    el.copy.addEventListener("click", copyOutput);
    el.save.addEventListener("click", saveOutput);

    bindFileControls(el.loadFile, el.fileInput, el.input, "input");
    bindFileControls(el.loadFile2, el.fileInput2, el.input2, "input2");

    window.addEventListener("hashchange", () => {
      const id = location.hash.replace(/^#/, "");
      if (tools.some((tool) => tool.id === id)) {
        activateTool(id);
      }
    });

    // 关闭/刷新标签页或切走时把未落盘的输入立即写掉，避免 300ms 防抖丢最后一次编辑
    window.addEventListener("pagehide", () => {
      if (inputPersistTimer) {
        persistInputNow();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && inputPersistTimer) {
        persistInputNow();
      }
    });
  }

  // 提供给各小工具的 shell API
  const shell = {
    getInput() {
      return el.input.value;
    },
    getInput2() {
      return el.input2.value;
    },
    getOutput() {
      return el.output.value;
    },
    setInput(value) {
      el.input.value = String(value === undefined || value === null ? "" : value);
    },
    setInput2(value) {
      el.input2.value = String(value === undefined || value === null ? "" : value);
    },
    setOutput(value) {
      el.output.value = String(value === undefined || value === null ? "" : value);
    },
    setPlaceholders(inputPlaceholder, outputPlaceholder, input2Placeholder) {
      el.input.placeholder = inputPlaceholder || "";
      el.output.placeholder = outputPlaceholder || "";
      if (input2Placeholder !== undefined) {
        el.input2.placeholder = input2Placeholder || "";
      }
    },
    persistInputSoon,
    recompute,
    setHint,
    toast,
    updateStats,
    saveToolState
  };

  /* ---------------- 启动 ---------------- */

  async function init() {
    bindSharedEvents();
    renderTabs();

    const stored = await storageGet([
      STORAGE_INPUT,
      STORAGE_INPUT_RIGHT,
      STORAGE_TOOL_STATES,
      STORAGE_ACTIVE_TOOL
    ]);
    toolStates =
      stored[STORAGE_TOOL_STATES] && typeof stored[STORAGE_TOOL_STATES] === "object"
        ? stored[STORAGE_TOOL_STATES]
        : {};

    const pending = await consumePendingText();
    const savedInput = typeof stored[STORAGE_INPUT] === "string" ? stored[STORAGE_INPUT] : "";
    el.input.value = pending || savedInput;
    el.input2.value = typeof stored[STORAGE_INPUT_RIGHT] === "string" ? stored[STORAGE_INPUT_RIGHT] : "";

    const hashId = location.hash.replace(/^#/, "");
    const storedActive = typeof stored[STORAGE_ACTIVE_TOOL] === "string" ? stored[STORAGE_ACTIVE_TOOL] : "";
    let initialId = tools[0] && tools[0].id;
    if (tools.some((tool) => tool.id === hashId)) {
      initialId = hashId;
    } else if (tools.some((tool) => tool.id === storedActive)) {
      initialId = storedActive;
    }

    activateTool(initialId, { force: true });
    if (el.input.value || el.input2.value) {
      persistInputSoon();
    }
    el.input.focus();
    const end = el.input.value.length;
    el.input.setSelectionRange(end, end);
  }

  init();
})();
