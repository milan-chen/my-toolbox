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
    sbStat: $("sbStat"),
    sbKey: $("sbKey"),
    workspaceIcon: $("workspaceIcon"),
    workspaceTitle: $("workspaceTitle"),
    workspaceDesc: $("workspaceDesc"),
    useOutput: $("useOutput"),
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
  let toastAction = null;
  let inputPersistTimer = null;
  let recomputeTimer = null;

  // 大文本（如几 MB 的日志/JSON）逐键同步计算会卡顿：超过阈值后延迟 150ms 再算
  const LARGE_INPUT_THRESHOLD = 100 * 1024;
  const LARGE_INPUT_DEBOUNCE_MS = 150;

  /* ---------------- 通用 UI 辅助 ---------------- */

  // 从文件 / 剪贴板带入的文本可能带 UTF-8 BOM：留在输入里会让首列表头/首行值对不上
  function stripBom(text) {
    return String(text === undefined || text === null ? "" : text).replace(/^\uFEFF/, "");
  }

  function hideToast() {
    el.toast.classList.remove("show");
  }

  // options.actionLabel + options.onAction：toast 里带一个可点击按钮（例如「撤销」）
  function toast(message, options) {
    const opts = options || {};
    el.toast.textContent = message;
    el.toast.classList.remove("has-action");
    toastAction = null;
    if (opts.actionLabel && typeof opts.onAction === "function") {
      const actionButton = document.createElement("button");
      actionButton.type = "button";
      actionButton.className = "toast-action";
      actionButton.textContent = opts.actionLabel;
      actionButton.addEventListener("click", () => {
        const handler = toastAction;
        toastAction = null;
        hideToast();
        if (handler) {
          handler();
        }
      });
      el.toast.appendChild(actionButton);
      el.toast.classList.add("has-action");
      toastAction = opts.onAction;
    }
    el.toast.classList.add("show");
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(hideToast, opts.duration || (toastAction ? 6000 : 1600));
  }

  function setHint(message) {
    const text = message || "";
    el.hint.textContent = text;
    // 提示条独立成行，没有内容时整行收起，避免留白
    el.hint.hidden = !text;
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
    // 状态栏同步输入统计；空输入时不显示，避免一行无信息量的 0
    el.sbStat.textContent = formatStats(el.input.value);
  }

  let computeSeq = 0;

  function cancelScheduledRecompute() {
    if (recomputeTimer) {
      clearTimeout(recomputeTimer);
      recomputeTimer = null;
    }
  }

  function scheduleRecompute() {
    cancelScheduledRecompute();
    // 立即递增版本号让在途异步结果作废：防抖窗口内上一轮结果迟到时不能再写回，
    // 否则旧结果会覆盖用户刚输入的新文本（点「作为输入」还会把旧结果填回输入框）
    computeSeq += 1;
    recomputeTimer = setTimeout(() => {
      recomputeTimer = null;
      recompute();
    }, LARGE_INPUT_DEBOUNCE_MS);
  }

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
  // computeSeq 用来丢弃用户继续输入/切换工具后到达的过期异步结果（进入防抖时也会先递增）。
  function recompute() {
    cancelScheduledRecompute();
    if (!activeInstance) {
      return;
    }
    const seq = ++computeSeq;
    let result;
    try {
      // 统一剥离 BOM 后再交给工具：避免首行/首列表头带 BOM 匹配不上
      result = activeInstance.compute(stripBom(el.input.value), stripBom(el.input2.value));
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

  // 侧边栏分组顺序固定在这里；工具只声明 group，未列出的分组按注册顺序追加到最后
  const GROUP_ORDER = ["文本处理", "数据格式", "开发辅助"];

  function renderTabs() {
    el.toolTabs.innerHTML = "";
    const groups = new Map();
    for (const tool of tools) {
      const name = tool.group || "其他";
      if (!groups.has(name)) {
        groups.set(name, []);
      }
      groups.get(name).push(tool);
    }
    const groupNames = GROUP_ORDER.filter((name) => groups.has(name)).concat(
      Array.from(groups.keys()).filter((name) => !GROUP_ORDER.includes(name))
    );
    for (const name of groupNames) {
      const group = document.createElement("div");
      group.className = "nav-group";
      const groupLabel = document.createElement("div");
      groupLabel.className = "nav-group-label";
      groupLabel.textContent = name;
      group.appendChild(groupLabel);
      for (const tool of groups.get(name)) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tool-tab";
        button.dataset.toolId = tool.id;
        button.setAttribute("role", "tab");
        button.setAttribute("aria-selected", "false");
        button.title = tool.desc ? `${tool.label} — ${tool.desc}` : tool.label;
        // icon 是工具源码里写死的静态 SVG 字符串，不含用户输入，可直接 innerHTML
        if (tool.icon) {
          button.innerHTML = tool.icon;
        }
        const text = document.createElement("span");
        text.className = "tool-tab-label";
        text.textContent = tool.label;
        button.appendChild(text);
        button.addEventListener("click", () => activateTool(tool.id));
        group.appendChild(button);
      }
      el.toolTabs.appendChild(group);
    }
  }

  // 工具声明了 example 就在首个工具栏末尾追加「填入示例」按钮
  function attachExampleButton(tool) {
    if (!tool.example) {
      return;
    }
    const bar = el.toolControls.querySelector(".toolbar") || el.toolControls;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-sm example-btn";
    button.textContent = "填入示例";
    button.title = "填入示例数据和示例选项，快速看效果（可撤销）";
    button.addEventListener("click", () => applyExample(tool));
    bar.appendChild(button);
  }

  // example 可以是对象，也可以是函数 (state) => ({ state, input, input2 })：
  // 后者用于按当前选项（如操作模式）给不同示例，避免「填入示例」永远只填固定那份
  function resolveExample(tool, state) {
    if (typeof tool.example === "function") {
      return tool.example(state) || {};
    }
    return tool.example || {};
  }

  function applyExample(tool) {
    const previousInput = el.input.value;
    const previousInput2 = el.input2.value;
    const previousState =
      activeToolId === tool.id && activeInstance
        ? Object.assign({}, toolStates[tool.id] || {}, activeInstance.getState())
        : Object.assign({}, toolStates[tool.id] || {});
    const example = resolveExample(tool, Object.assign({}, previousState));
    // example 省略 input 时不改输入框（如「获取当前时间戳」模式不需要示例输入）
    const hasExampleInput = typeof example.input === "string";
    const exampleInput = hasExampleInput ? example.input : previousInput;
    const exampleInput2 = typeof example.input2 === "string" ? example.input2 : "";

    if (hasExampleInput) {
      el.input.value = exampleInput;
    }
    if (tool.dualInput) {
      el.input2.value = exampleInput2;
    }
    activateTool(tool.id, { force: true, state: Object.assign({}, previousState, example.state || {}) });
    persistInputSoon();
    el.input.focus();
    toast("已填入示例", {
      actionLabel: "撤销",
      onAction() {
        // 切走工具后这次撤销失去上下文，直接作废
        if (activeToolId !== tool.id) {
          return;
        }
        // 只回滚仍停留在示例值上的字段：撤销前用户又改过的输入和选项保留
        let restored = false;
        let kept = false;
        if (hasExampleInput) {
          if (el.input.value === exampleInput) {
            el.input.value = previousInput;
            restored = true;
          } else {
            kept = true;
          }
        }
        if (tool.dualInput) {
          if (el.input2.value === exampleInput2) {
            el.input2.value = previousInput2;
            restored = true;
          } else {
            kept = true;
          }
        }
        const appliedState = example.state || {};
        const currentState = Object.assign(
          {},
          toolStates[tool.id] || {},
          activeInstance ? activeInstance.getState() : {}
        );
        const nextState = Object.assign({}, currentState);
        for (const key of Object.keys(appliedState)) {
          if (currentState[key] === appliedState[key]) {
            if (Object.prototype.hasOwnProperty.call(previousState, key)) {
              nextState[key] = previousState[key];
            } else {
              delete nextState[key];
            }
            restored = true;
          } else {
            kept = true;
          }
        }
        if (restored) {
          activateTool(tool.id, { force: true, state: nextState });
          persistInputNow();
        }
        el.input.focus();
        toast(restored ? (kept ? "已恢复示例前的内容，保留了你后来的修改" : "已恢复") : "内容已被修改，未撤销");
      }
    });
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
    // 调用方（如“填入示例”/撤销）可直接指定本次工具状态，覆盖已保存的旧状态
    if (opts.state && typeof opts.state === "object") {
      toolStates[tool.id] = Object.assign({}, opts.state);
    }
    for (const button of el.toolTabs.querySelectorAll(".tool-tab")) {
      const isActive = button.dataset.toolId === tool.id;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-selected", isActive ? "true" : "false");
    }

    // 工作区顶部显示当前工具名称 + 一句话说明；标签页标题同步方便多开标签时辨认
    if (el.workspaceTitle) {
      el.workspaceTitle.textContent = tool.label;
    }
    if (el.workspaceDesc) {
      el.workspaceDesc.textContent = tool.desc || "";
    }
    if (el.workspaceIcon) {
      el.workspaceIcon.innerHTML = tool.icon || "";
      el.workspaceIcon.hidden = !tool.icon;
    }
    document.title = `${tool.label} · 我的工具箱`;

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
    attachExampleButton(tool);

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
      const text = stripBom(await file.text());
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
    const tool = tools.find((item) => item.id === activeToolId);
    // 工具可声明 exportFile: { ext: "sql" | "json", crlf: true }；
    // 默认按 LF 导出，只有「分隔符」保留原站点的 CRLF 行为
    const exportMeta = (tool && tool.exportFile) || {};
    const ext = exportMeta.ext || "txt";
    const body = exportMeta.crlf === true ? text.replace(/\r?\n/g, "\r\n") : text;
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = `my-toolbox-${activeToolId || "tool"}-${stamp}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("已保存");
  }

  async function copyText(text) {
    if (!text) {
      return false;
    }
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 某些受保护页面里 Clipboard API 会被拒绝，退回 execCommand
    }
    try {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.top = "-1000px";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      const ok = document.execCommand("copy");
      helper.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function copyOutput() {
    const text = el.output.value;
    if (!text.trim()) {
      toast("暂无数据");
      return;
    }
    const ok = await copyText(text);
    toast(ok ? "已复制" : "复制失败，请手动复制");
  }

  /* ---------------- 共享事件绑定 ---------------- */

  function bindTextareaInput(textarea) {
    textarea.addEventListener("input", () => {
      if (textarea.value.length > LARGE_INPUT_THRESHOLD) {
        scheduleRecompute();
      } else {
        recompute();
      }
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
    // 状态栏快捷键提示按平台显示：非 macOS 用 Ctrl K
    if (el.sbKey && !/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "")) {
      el.sbKey.textContent = "Ctrl K";
    }
    bindTextareaInput(el.input);
    bindTextareaInput(el.input2);

    // 清空只作用于左侧/共享输入（不再连带清掉对比工具隐藏的右侧输入），并保留一次撤销机会
    el.clear.addEventListener("click", () => {
      const previous = el.input.value;
      if (!previous) {
        el.input.focus();
        return;
      }
      el.input.value = "";
      recompute(); // 同时递增 computeSeq，丢弃可能还在路上的异步计算结果
      persistInputSoon();
      el.input.focus();
      toast("已清空输入", {
        actionLabel: "撤销",
        onAction() {
          if (el.input.value !== "") {
            return; // 清空后用户又输入了新内容，不覆盖
          }
          el.input.value = previous;
          recompute();
          persistInputNow();
          el.input.focus();
          toast("已恢复");
        }
      });
    });

    // 结果回填到输入框：在同一工具里继续处理（例如 SQL IN 结果 → 分隔符），不用手动复制粘贴
    el.useOutput.addEventListener("click", () => {
      const output = el.output.value;
      if (!output) {
        toast("暂无结果");
        return;
      }
      const previous = el.input.value;
      el.input.value = output;
      recompute();
      persistInputNow();
      el.input.focus();
      toast("结果已填入输入", {
        actionLabel: "撤销",
        onAction() {
          if (el.input.value !== output) {
            return; // 回填后用户改过输入，不覆盖
          }
          el.input.value = previous;
          recompute();
          persistInputNow();
        }
      });
    });

    el.copy.addEventListener("click", copyOutput);
    el.save.addEventListener("click", saveOutput);

    bindFileControls(el.loadFile, el.fileInput, el.input, "input");
    bindFileControls(el.loadFile2, el.fileInput2, el.input2, "input2");

    window.addEventListener("hashchange", () => {
      const id = resolveLegacyToolId(location.hash.replace(/^#/, ""), null);
      if (tools.some((tool) => tool.id === id)) {
        activateTool(id);
      }
    });

    // 竖向 tablist 的常规键盘操作：↑ ↓ Home End 切换工具（仅侧边栏获得焦点时生效）
    el.toolTabs.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        // 结束键盘切换，把焦点还给输入框继续干活
        el.input.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        return;
      }
      const buttons = Array.from(el.toolTabs.querySelectorAll(".tool-tab"));
      const index = buttons.indexOf(document.activeElement);
      if (index === -1) {
        return;
      }
      event.preventDefault();
      let next = index;
      if (event.key === "ArrowDown") {
        next = (index + 1) % buttons.length;
      } else if (event.key === "ArrowUp") {
        next = (index - 1 + buttons.length) % buttons.length;
      } else if (event.key === "Home") {
        next = 0;
      } else {
        next = buttons.length - 1;
      }
      buttons[next].focus();
      activateTool(buttons[next].dataset.toolId);
    });

    // ⌘K / Ctrl+K：把焦点送到侧边栏当前工具，随后可用 ↑ ↓ Home End 切换
    let kbdHintShown = false;
    document.addEventListener("keydown", (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      if (String(event.key).toLowerCase() !== "k") {
        return;
      }
      event.preventDefault();
      const target =
        el.toolTabs.querySelector(".tool-tab.active") || el.toolTabs.querySelector(".tool-tab");
      if (!target) {
        return;
      }
      target.focus();
      if (!kbdHintShown) {
        kbdHintShown = true;
        toast("↑ ↓ 选择工具，Esc 返回输入");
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
    copyText,
    recompute,
    setHint,
    toast,
    updateStats,
    saveToolState
  };

  /* ---------------- 启动 ---------------- */

  // 旧版「编码/时间」是一个合并工具（id: encode-time，11 个模式）：
  // 拆成 编码转换 / 哈希摘要 / 时间戳转换 后，把旧状态按 mode 迁到对应新工具，避免用户升级后丢选项
  function migrateLegacyEncodeTime(stateMap) {
    const legacy = stateMap["encode-time"];
    if (!legacy || typeof legacy !== "object") {
      return null;
    }
    const mode = typeof legacy.mode === "string" ? legacy.mode : "";
    let targetId = "codec";
    if (["md5", "sha256", "sha512"].includes(mode)) {
      targetId = "hash";
    } else if (["ts-to-date", "date-to-ts"].includes(mode)) {
      targetId = "timestamp";
    }
    if (!stateMap[targetId]) {
      if (targetId === "codec") {
        stateMap[targetId] = {
          mode: /^(url|base64|unicode)-(encode|decode|escape|unescape)$/.test(mode) ? mode : "url-encode",
          urlScope: legacy.urlScope === "uri" ? "uri" : "component",
          base64UrlSafe: legacy.base64UrlSafe === true
        };
      } else if (targetId === "timestamp") {
        const migrated = { mode: mode === "date-to-ts" ? "date-to-ts" : "ts-to-date" };
        // 只迁有值的字段：undefined 会覆盖 mount 里的默认值
        for (const key of ["timeZone", "timestampUnit", "outputUnit", "showMillis"]) {
          if (legacy[key] !== undefined) {
            migrated[key] = legacy[key];
          }
        }
        stateMap[targetId] = migrated;
      } else {
        stateMap[targetId] = {};
      }
    }
    delete stateMap["encode-time"];
    return targetId;
  }

  // 旧的 #encode-time 地址 / 上次工具记录按迁移结果落到对应新工具，缺省进「编码转换」
  function resolveLegacyToolId(id, legacyTarget) {
    if (id === "encode-time") {
      return legacyTarget || "codec";
    }
    return id;
  }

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
    const legacyActiveTarget = migrateLegacyEncodeTime(toolStates);

    const pending = await consumePendingText();
    const savedInput = typeof stored[STORAGE_INPUT] === "string" ? stored[STORAGE_INPUT] : "";
    el.input.value = stripBom(pending || savedInput);
    el.input2.value = stripBom(typeof stored[STORAGE_INPUT_RIGHT] === "string" ? stored[STORAGE_INPUT_RIGHT] : "");

    const hashId = resolveLegacyToolId(location.hash.replace(/^#/, ""), legacyActiveTarget);
    const storedActive = resolveLegacyToolId(
      typeof stored[STORAGE_ACTIVE_TOOL] === "string" ? stored[STORAGE_ACTIVE_TOOL] : "",
      legacyActiveTarget
    );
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
