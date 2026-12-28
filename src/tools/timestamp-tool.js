/*
 * 工具：时间戳转换。
 * 时间戳 → 日期（时区、秒/毫秒自动识别、可选毫秒显示）与日期 → 时间戳，
 * 支持单行或多行批量转换。从原「编码/时间」拆出。
 * 纯逻辑在 tools-core/timestamp.js 的 timestampTool()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "ts-to-date",
    timeZone: "Asia/Shanghai",
    timestampUnit: "auto",
    outputUnit: "milliseconds",
    showMillis: false
  };

  const PLACEHOLDERS = {
    "ts-to-date": { input: "1700000000000\n或每行一个时间戳", output: "2023-11-15 06:13:20" },
    "date-to-ts": { input: "2023-11-15 06:13:20\n或每行一个日期", output: "1700000000000" },
    now: {
      input: "此模式无需输入，点「刷新当前时间」获取最新时间",
      output:
        "当前时间（Asia/Shanghai）  2023-11-15 06:13:20\n时间戳（秒）  1700000000\n时间戳（毫秒）  1700000000123"
    }
  };

  // 每个操作模式各配一份示例：填示例时按当前模式取对应输入（now 不需要示例输入）
  const EXAMPLES = {
    "ts-to-date": { input: "1700000000000\n1700000001000" },
    "date-to-ts": { input: "2023-11-15 06:13:20\n2023-11-15 06:13:30" },
    now: {}
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="timestampMode">操作</label>
      <select id="timestampMode" class="select">
        <option value="ts-to-date">时间戳 → 日期</option>
        <option value="date-to-ts">日期 → 时间戳</option>
        <option value="now">获取当前时间戳</option>
      </select>

      <span class="field-group" data-show-for="ts-to-date,date-to-ts,now">
        <label class="field-label" for="timeZone">时区</label>
        <select id="timeZone" class="select">
          <option value="Asia/Shanghai">Asia/Shanghai (UTC+8)</option>
          <option value="UTC">UTC</option>
          <option value="local">本机时区</option>
        </select>
      </span>

      <span class="field-group" data-show-for="now">
        <button id="timestampRefresh" class="btn btn-sm" type="button" title="重新读取当前时间">刷新当前时间</button>
      </span>

      <span class="field-group" data-show-for="ts-to-date">
        <label class="field-label" for="timestampUnit">输入单位</label>
        <select id="timestampUnit" class="select">
          <option value="auto">自动识别</option>
          <option value="seconds">秒</option>
          <option value="milliseconds">毫秒</option>
        </select>
        <label class="chk" title="日期后显示 .SSS 毫秒"><input id="showMillis" type="checkbox"> 显示毫秒</label>
      </span>

      <span class="field-group" data-show-for="date-to-ts">
        <label class="field-label" for="outputUnit">输出单位</label>
        <select id="outputUnit" class="select">
          <option value="milliseconds">毫秒</option>
          <option value="seconds">秒</option>
        </select>
      </span>
    </div>
  `;

  Toolbox.tools.push({
    id: "timestamp",
    label: "时间戳转换",
    group: "开发辅助",
    desc: "时间戳与日期互转，可获取当前时间戳",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 1.9"/></svg>',
    defaultState: DEFAULT_STATE,
    example(state) {
      const mode = state && EXAMPLES[state.mode] ? state.mode : "ts-to-date";
      const entry = EXAMPLES[mode];
      const result = { state: { mode } };
      if (typeof entry.input === "string") {
        result.input = entry.input;
      }
      return result;
    },
    placeholders: PLACEHOLDERS["ts-to-date"],
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#timestampMode"),
        timeZone: $("#timeZone"),
        timestampUnit: $("#timestampUnit"),
        showMillis: $("#showMillis"),
        outputUnit: $("#outputUnit"),
        refresh: $("#timestampRefresh"),
        groups: Array.from(container.querySelectorAll(".field-group"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = ["ts-to-date", "date-to-ts", "now"].includes(state.mode) ? state.mode : "ts-to-date";
      els.timeZone.value = ["Asia/Shanghai", "UTC", "local"].includes(state.timeZone) ? state.timeZone : "Asia/Shanghai";
      els.timestampUnit.value = ["auto", "seconds", "milliseconds"].includes(state.timestampUnit)
        ? state.timestampUnit
        : "auto";
      els.showMillis.checked = state.showMillis === true;
      els.outputUnit.value = state.outputUnit === "seconds" ? "seconds" : "milliseconds";

      function syncModeDependents() {
        const mode = els.mode.value;
        for (const group of els.groups) {
          group.hidden = group.dataset.showFor.split(",").indexOf(mode) === -1;
        }
        const placeholder = PLACEHOLDERS[mode] || PLACEHOLDERS["ts-to-date"];
        shell.setPlaceholders(placeholder.input, placeholder.output);
      }

      function readState() {
        return {
          mode: els.mode.value,
          timeZone: els.timeZone.value,
          timestampUnit: els.timestampUnit.value,
          outputUnit: els.outputUnit.value,
          showMillis: els.showMillis.checked
        };
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [els.mode, els.timeZone, els.timestampUnit, els.outputUnit, els.showMillis]) {
        el.addEventListener("change", onOptionChange);
      }
      els.refresh.addEventListener("click", () => {
        shell.recompute();
        shell.toast("已刷新当前时间");
      });
      syncModeDependents();

      function mapError(result) {
        if (result.error === "INVALID_TIMESTAMP") {
          return `第 ${result.line} 行不是合法时间戳：${result.value.trim()}`;
        }
        if (result.error === "INVALID_DATE") {
          return `第 ${result.line} 行不是合法日期：${result.value.trim()}`;
        }
        return `转换失败：${result.error || "未知错误"}`;
      }

      return {
        getState: readState,
        compute(input) {
          const current = readState();
          // now 模式不需要输入，空输入也要出结果
          if (current.mode !== "now" && !input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.timestampTool(input, current);
          if (!result.ok) {
            return { output: "", hint: mapError(result) };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
