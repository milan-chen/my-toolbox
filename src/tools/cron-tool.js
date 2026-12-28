/*
 * 工具：Cron 表达式解析。
 * 输入一条 Cron 表达式（5 段 Linux 或 6 段 Spring），输出字段释义 + 接下来 N 次执行时间。
 * 纯逻辑在 tools-core/cron.js 的 cronTool()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    count: 5,
    timeZone: "Asia/Shanghai"
  };

  const PLACEHOLDERS = {
    input: "0 0/5 * * * ?\n或 5 段（Linux）：*/15 * * * *",
    output: "字段解析 + 接下来 N 次执行时间（如 2026-12-28 12:05:00）"
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="cronCount">显示接下来</label>
      <input id="cronCount" class="text-input text-input-narrow" type="number" min="1" max="50" step="1">
      <span class="action-label">次</span>
      <label class="field-label" for="cronTimeZone">时区</label>
      <select id="cronTimeZone" class="select">
        <option value="Asia/Shanghai">Asia/Shanghai (UTC+8)</option>
        <option value="UTC">UTC</option>
        <option value="local">本机时区</option>
      </select>
      <span class="action-label">支持 5 段（分 时 日 月 周）或 6 段（秒 分 时 日 月 周）</span>
    </div>
  `;

  Toolbox.tools.push({
    id: "cron",
    label: "Cron",
    group: "开发辅助",
    desc: "解析 Cron 表达式并计算下次执行时间",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M8 3.5v5M16 3.5v5M4 10.5h16"/><path d="M12 13.5v3l2 1.5"/></svg>',
    defaultState: DEFAULT_STATE,
    example: {
      state: { count: 5, timeZone: "Asia/Shanghai" },
      input: "0 0/5 * * * ?"
    },
    placeholders: PLACEHOLDERS,
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        count: $("#cronCount"),
        timeZone: $("#cronTimeZone")
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.count.value = Number.isFinite(Number(state.count)) && Number(state.count) >= 1 ? String(Math.min(50, Number(state.count))) : "5";
      els.timeZone.value = ["Asia/Shanghai", "UTC", "local"].includes(state.timeZone) ? state.timeZone : "Asia/Shanghai";

      function readState() {
        const count = Number(els.count.value);
        return {
          count: Number.isFinite(count) && count >= 1 ? Math.min(50, Math.floor(count)) : 5,
          timeZone: els.timeZone.value
        };
      }

      function onOptionChange() {
        shell.saveToolState();
        shell.recompute();
      }

      els.count.addEventListener("input", onOptionChange);
      els.timeZone.addEventListener("change", onOptionChange);

      function mapError(result) {
        if (result.error === "INVALID_CRON" || result.error === "NO_MATCH") {
          return result.message || "Cron 表达式无法解析";
        }
        return `Cron 解析失败：${result.error || "未知错误"}`;
      }

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.cronTool(input, readState());
          if (!result.ok) {
            return { output: "", hint: mapError(result) };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
