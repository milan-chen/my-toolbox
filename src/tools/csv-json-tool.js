/*
 * 工具：CSV ↔ JSON 互转。
 * CSV → JSON：首行可当表头生成对象数组（或不用表头生成二维数组），可选自动识别数字/布尔。
 * JSON → CSV：对象数组转 CSV，字段取所有对象 key 的并集，缺失补空，含分隔符/引号/换行的值自动加引号。
 * 纯逻辑在 tools-core/csv-json.js 的 csvJsonTool()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "csv-to-json",
    delimiter: "auto",
    hasHeader: true,
    parseTypes: false,
    showHeader: true
  };

  const PLACEHOLDERS = {
    "csv-to-json": {
      input: "id,name,phone\n1,alice,13800000001\n2,bob,13800000002",
      output: '[\n  {\n    "id": "1",\n    "name": "alice",\n    "phone": "13800000001"\n  },\n  …\n]'
    },
    "json-to-csv": {
      input: '[{"id":1,"name":"alice"},{"id":2,"name":"bob"}]',
      output: "id,name\n1,alice\n2,bob"
    }
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="csvJsonMode">操作</label>
      <select id="csvJsonMode" class="select">
        <option value="csv-to-json">CSV → JSON</option>
        <option value="json-to-csv">JSON → CSV</option>
      </select>
      <label class="field-label" for="csvJsonDelimiter">分隔符</label>
      <select id="csvJsonDelimiter" class="select">
        <option value="auto">自动识别（逗号/Tab/分号/竖线）</option>
        <option value="\\t">Tab（Excel 粘贴）</option>
        <option value=",">逗号 ,</option>
        <option value=";">分号 ;</option>
        <option value="|">竖线 |</option>
      </select>
      <label class="chk" data-show-for="csv-to-json" title="首行当表头，每行数据生成一个 JSON 对象"><input id="csvJsonHasHeader" type="checkbox"> 首行是表头</label>
      <label class="chk" data-show-for="csv-to-json" title="纯数字转 number、true/false 转 boolean；前导 0（如 00123）和超长数字仍保留为字符串"><input id="csvJsonParseTypes" type="checkbox"> 自动识别类型</label>
      <label class="chk" data-show-for="json-to-csv" title="第一行输出字段名"><input id="csvJsonShowHeader" type="checkbox"> 输出表头</label>
    </div>
  `;

  Toolbox.tools.push({
    id: "csv-json",
    label: "CSV/JSON",
    group: "数据格式",
    desc: "CSV 与 JSON 双向转换",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15"/></svg>',
    defaultState: DEFAULT_STATE,
    example(state) {
      const mode = state && state.mode === "json-to-csv" ? "json-to-csv" : "csv-to-json";
      return {
        state: { mode },
        input:
          mode === "json-to-csv"
            ? '[{"id":1,"name":"alice"},{"id":2,"name":"bob"}]'
            : "id,name,phone\n1,alice,13800000001\n2,bob,13800000002"
      };
    },
    placeholders: PLACEHOLDERS["csv-to-json"],
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#csvJsonMode"),
        delimiter: $("#csvJsonDelimiter"),
        hasHeader: $("#csvJsonHasHeader"),
        parseTypes: $("#csvJsonParseTypes"),
        showHeader: $("#csvJsonShowHeader"),
        groups: Array.from(container.querySelectorAll("[data-show-for]"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = state.mode === "json-to-csv" ? "json-to-csv" : "csv-to-json";
      els.delimiter.value = ["auto", "\\t", ",", ";", "|"].includes(state.delimiter) ? state.delimiter : "auto";
      els.hasHeader.checked = state.hasHeader !== false;
      els.parseTypes.checked = state.parseTypes === true;
      els.showHeader.checked = state.showHeader !== false;

      function syncModeDependents() {
        const mode = els.mode.value;
        for (const group of els.groups) {
          group.hidden = group.dataset.showFor.split(",").indexOf(mode) === -1;
        }
        const placeholder = PLACEHOLDERS[mode] || PLACEHOLDERS["csv-to-json"];
        shell.setPlaceholders(placeholder.input, placeholder.output);
      }

      function readState() {
        return {
          mode: els.mode.value,
          delimiter: els.delimiter.value,
          hasHeader: els.hasHeader.checked,
          parseTypes: els.parseTypes.checked,
          showHeader: els.showHeader.checked
        };
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [els.mode, els.delimiter, els.hasHeader, els.parseTypes, els.showHeader]) {
        el.addEventListener("change", onOptionChange);
      }
      syncModeDependents();

      function mapError(result) {
        if (result.error === "INVALID_JSON") {
          if (result.line !== null && result.line !== undefined) {
            return `JSON 解析失败（第 ${result.line} 行）：${result.message || ""}`;
          }
          return `JSON 解析失败：${result.message || ""}`;
        }
        if (result.error === "NOT_ARRAY") {
          return "JSON 输入需要是对象数组，例如 [{\"id\":1}]";
        }
        if (result.error === "NOT_OBJECT_ARRAY") {
          return `第 ${result.line} 项不是对象，无法转成 CSV（每一行需要是 {\"字段\": 值}）`;
        }
        if (result.error === "COLUMN_MISMATCH") {
          return result.message || "数据列数多于表头列数";
        }
        return `转换失败：${result.error || "未知错误"}`;
      }

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.csvJsonTool(input, readState());
          if (!result.ok) {
            return { output: "", hint: mapError(result) };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
