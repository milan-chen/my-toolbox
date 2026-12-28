/*
 * 工具：正则提取 / 替换。
 * 匹配逻辑在 tools-core/regex.js 的 regexProcess()，浏览器里优先丢进 regex-worker.js：
 * 超过 800ms 直接 terminate Worker，防止灾难性回溯把整个标签页卡死。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });
  const WORKER_TIMEOUT_MS = 800;

  const DEFAULT_STATE = {
    mode: "extract",
    pattern: "",
    flagG: true,
    flagI: false,
    flagM: true,
    flagS: false,
    group: 0,
    join: "newline",
    dedupe: false,
    replacement: ""
  };

  const JOIN_MAP = {
    newline: "\n",
    comma: ", ",
    space: " ",
    semicolon: "; "
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="regexMode">操作</label>
      <select id="regexMode" class="select">
        <option value="extract">提取匹配</option>
        <option value="replace">替换</option>
      </select>
      <label class="field-label" for="regexPattern">正则</label>
      <input id="regexPattern" class="text-input text-input-wide" type="text" placeholder="例如：id=(\\d+)" spellcheck="false" autocomplete="off" title="只写正则本体，不要两边的斜杠">
      <span class="field-label">标志</span>
      <label class="chk" title="全局：找出所有匹配；不勾只处理第一个"><input id="regexFlagG" type="checkbox"> g</label>
      <label class="chk" title="忽略大小写"><input id="regexFlagI" type="checkbox"> i</label>
      <label class="chk" title="多行：^ 和 $ 匹配每行开头/结尾"><input id="regexFlagM" type="checkbox"> m</label>
      <label class="chk" title="点号 . 也匹配换行"><input id="regexFlagS" type="checkbox"> s</label>

      <span class="field-group" data-show-for="extract">
        <label class="field-label" for="regexGroup">提取组</label>
        <input id="regexGroup" class="text-input text-input-narrow" type="number" min="0" max="20" step="1" value="0" title="0 = 整个匹配，1 = 第 1 个括号捕获的内容">
        <label class="field-label" for="regexJoin">连接</label>
        <select id="regexJoin" class="select">
          <option value="newline">换行</option>
          <option value="comma">逗号 + 空格</option>
          <option value="space">空格</option>
          <option value="semicolon">分号 + 空格</option>
        </select>
        <label class="chk" title="提取出的值去重，保留首次出现顺序"><input id="regexDedupe" type="checkbox"> 去重</label>
      </span>

      <span class="field-group" data-show-for="replace">
        <label class="field-label" for="regexReplacement">替换为</label>
        <input id="regexReplacement" class="text-input text-input-wide" type="text" placeholder="支持 $1 $2 $&，留空=删除" spellcheck="false" autocomplete="off">
      </span>
    </div>
  `;

  Toolbox.tools.push({
    id: "regex",
    label: "正则",
    group: "文本处理",
    desc: "正则提取匹配与替换",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 7-5 5 5 5"/><path d="m16 7 5 5-5 5"/><path d="m14 5-4 14"/></svg>',
    defaultState: DEFAULT_STATE,
    example: {
      state: {
        mode: "extract",
        pattern: "id=(\\d+)",
        flagG: true,
        flagI: false,
        flagM: true,
        flagS: false,
        group: 1,
        join: "newline",
        dedupe: true,
        replacement: ""
      },
      input: "2024-01-01 INFO request id=1001 ok\n2024-01-01 INFO request id=1002 ok\n2024-01-01 WARN retry id=1001 failed"
    },
    placeholders: {
      input: "粘贴日志或文本……\n或者把文本文件拖进来",
      output: "提取 / 替换结果会显示在这里"
    },
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#regexMode"),
        pattern: $("#regexPattern"),
        flagG: $("#regexFlagG"),
        flagI: $("#regexFlagI"),
        flagM: $("#regexFlagM"),
        flagS: $("#regexFlagS"),
        group: $("#regexGroup"),
        join: $("#regexJoin"),
        dedupe: $("#regexDedupe"),
        replacement: $("#regexReplacement"),
        groups: Array.from(container.querySelectorAll(".field-group"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = state.mode;
      els.pattern.value = typeof state.pattern === "string" ? state.pattern : "";
      els.flagG.checked = state.flagG !== false;
      els.flagI.checked = state.flagI === true;
      els.flagM.checked = state.flagM !== false;
      els.flagS.checked = state.flagS === true;
      els.group.value = String(Number.isFinite(Number(state.group)) ? Number(state.group) : 0);
      els.join.value = JOIN_MAP[state.join] ? state.join : "newline";
      els.dedupe.checked = state.dedupe === true;
      els.replacement.value = typeof state.replacement === "string" ? state.replacement : "";

      function syncModeDependents() {
        const mode = els.mode.value;
        for (const group of els.groups) {
          group.hidden = group.dataset.showFor !== mode;
        }
      }

      function readState() {
        return {
          mode: els.mode.value,
          pattern: els.pattern.value,
          flagG: els.flagG.checked,
          flagI: els.flagI.checked,
          flagM: els.flagM.checked,
          flagS: els.flagS.checked,
          group: els.group.value,
          join: els.join.value,
          dedupe: els.dedupe.checked,
          replacement: els.replacement.value
        };
      }

      function buildFlags(current) {
        return (
          (current.flagG ? "g" : "") +
          (current.flagI ? "i" : "") +
          (current.flagM ? "m" : "") +
          (current.flagS ? "s" : "")
        );
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const select of [els.mode, els.join]) {
        select.addEventListener("change", onOptionChange);
      }
      for (const checkbox of [els.flagG, els.flagI, els.flagM, els.flagS, els.dedupe]) {
        checkbox.addEventListener("change", onOptionChange);
      }
      for (const input of [els.pattern, els.group, els.replacement]) {
        input.addEventListener("input", onOptionChange);
      }
      syncModeDependents();

      /* ---------- Worker：带超时保护的正则执行 ---------- */
      let worker = null;
      let workerBroken = false;
      let requestId = 0;
      const pending = new Map();

      // 结束某个 Worker 实例上的所有请求；超时/卸载时 terminate，加载失败时回退主线程
      function settleWorker(targetWorker, outcome) {
        if (!targetWorker) {
          return;
        }
        if (outcome.timeout || outcome.fallback) {
          try {
            targetWorker.terminate();
          } catch {
            // ignore
          }
          if (worker === targetWorker) {
            worker = null;
          }
        }
        for (const [pendingId, entry] of Array.from(pending.entries())) {
          if (entry.worker !== targetWorker) {
            continue;
          }
          pending.delete(pendingId);
          clearTimeout(entry.timer);
          entry.resolve(outcome);
        }
      }

      function ensureWorker() {
        if (worker || workerBroken) {
          return worker;
        }
        if (typeof Worker === "undefined") {
          workerBroken = true;
          return null;
        }
        let created;
        try {
          created = new Worker("regex-worker.js");
        } catch {
          workerBroken = true;
          worker = null;
          return null;
        }
        worker = created;
        created.onmessage = (event) => {
          const data = event.data || {};
          const entry = pending.get(data.id);
          if (!entry) {
            return;
          }
          pending.delete(data.id);
          clearTimeout(entry.timer);
          entry.resolve({ result: data.result });
        };
        created.onerror = () => {
          // Worker 加载失败（例如直接以 file:// 打开调试页面）：回退主线程同步计算
          workerBroken = true;
          settleWorker(created, { fallback: true });
        };
        return created;
      }

      function runInWorker(text, options) {
        const currentWorker = ensureWorker();
        if (!currentWorker) {
          return Promise.resolve({ fallback: true });
        }
        const id = ++requestId;
        return new Promise((resolve) => {
          // 超时按 Worker 实例统一结算，避免旧请求的定时器误杀后来新建的 Worker
          const timer = setTimeout(() => {
            settleWorker(currentWorker, { timeout: true });
          }, WORKER_TIMEOUT_MS);
          pending.set(id, { resolve, timer, worker: currentWorker });
          try {
            currentWorker.postMessage({ id, text, options });
          } catch {
            pending.delete(id);
            clearTimeout(timer);
            resolve({ fallback: true });
          }
        });
      }

      function mapResult(result) {
        if (!result || !result.ok) {
          if (result && result.error === "EMPTY_PATTERN") {
            return { output: "", hint: "请输入正则表达式" };
          }
          if (result && result.error === "INVALID_REGEX") {
            return { output: "", hint: `正则表达式无效：${result.message || ""}` };
          }
          return { output: "", hint: `正则执行失败：${(result && result.error) || "未知错误"}` };
        }
        return { output: result.output, hint: "" };
      }

      function buildCoreOptions(current) {
        return {
          mode: current.mode,
          pattern: current.pattern,
          flags: buildFlags(current),
          group: current.group,
          joinSeparator: JOIN_MAP[current.join] === undefined ? "\n" : JOIN_MAP[current.join],
          dedupe: current.dedupe,
          replacement: current.replacement
        };
      }

      return {
        getState: readState,
        // 切换工具时释放 Worker 与定时器，避免后台残留
        unmount() {
          workerBroken = true;
          settleWorker(worker, { timeout: true });
        },
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const current = readState();
          if (!current.pattern) {
            return { output: "", hint: "请输入正则表达式" };
          }
          const flags = buildFlags(current);
          // 先同步校验语法，错误立即给出，不必等 Worker
          try {
            new RegExp(current.pattern, flags);
          } catch (err) {
            return { output: "", hint: `正则表达式无效：${err && err.message ? err.message : String(err)}` };
          }
          const coreOptions = buildCoreOptions(current);
          if (workerBroken || typeof Worker === "undefined") {
            return mapResult(ToolsCore.regexProcess(input, coreOptions));
          }
          return runInWorker(input, coreOptions).then((outcome) => {
            if (outcome.timeout) {
              return { output: "", hint: "正则执行超时（可能存在回溯爆炸），已中止" };
            }
            if (outcome.fallback) {
              return mapResult(ToolsCore.regexProcess(input, coreOptions));
            }
            return mapResult(outcome.result);
          });
        }
      };
    }
  });
})();
