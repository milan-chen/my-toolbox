/*
 * 工具：编码 / 时间转换。
 * 包含 URL 编解码、Base64 编解码、Unicode(\uXXXX) 转义、时间戳 ↔ 日期（带时区）。
 * 纯逻辑在 tools-core/encode-time.js 的 encodeTime()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "url-encode",
    urlScope: "component",
    base64UrlSafe: false,
    timeZone: "Asia/Shanghai",
    timestampUnit: "auto",
    outputUnit: "milliseconds",
    showMillis: false
  };

  const PLACEHOLDERS = {
    "url-encode": { input: "hello world & more", output: "hello%20world%20%26%20more" },
    "url-decode": { input: "%E4%BD%A0%E5%A5%BD%20world", output: "你好 world" },
    "base64-encode": { input: "你好", output: "5L2g5aW9" },
    "base64-decode": { input: "5L2g5aW9", output: "你好" },
    "unicode-escape": { input: "中文 a", output: "\\u4E2D\\u6587 a" },
    "unicode-unescape": { input: "\\u4E2D\\u6587 a", output: "中文 a" },
    "ts-to-date": { input: "1700000000000\n或每行一个时间戳", output: "2023-11-15 06:13:20" },
    "date-to-ts": { input: "2023-11-15 06:13:20\n或每行一个日期", output: "1700000000000" }
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="encodeMode">操作</label>
      <select id="encodeMode" class="select">
        <option value="url-encode">URL 编码</option>
        <option value="url-decode">URL 解码</option>
        <option value="base64-encode">Base64 编码</option>
        <option value="base64-decode">Base64 解码</option>
        <option value="unicode-escape">Unicode 转义（→ \\uXXXX）</option>
        <option value="unicode-unescape">Unicode 反转义（\\uXXXX → 字符）</option>
        <option value="ts-to-date">时间戳 → 日期</option>
        <option value="date-to-ts">日期 → 时间戳</option>
      </select>

      <span class="field-group" data-show-for="url-encode">
        <label class="field-label" for="urlScope">范围</label>
        <select id="urlScope" class="select">
          <option value="component">参数值（encodeURIComponent）</option>
          <option value="uri">整个 URL（encodeURI）</option>
        </select>
      </span>

      <span class="field-group" data-show-for="base64-encode">
        <label class="chk" title="输出 - _ 并去掉末尾 =，适合放进 URL"><input id="base64UrlSafe" type="checkbox"> URL 安全（- _，去掉 =）</label>
      </span>

      <span class="field-group" data-show-for="ts-to-date,date-to-ts">
        <label class="field-label" for="timeZone">时区</label>
        <select id="timeZone" class="select">
          <option value="Asia/Shanghai">Asia/Shanghai (UTC+8)</option>
          <option value="UTC">UTC</option>
          <option value="local">本机时区</option>
        </select>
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
    id: "encode-time",
    label: "编码/时间",
    defaultState: DEFAULT_STATE,
    example: {
      state: { mode: "ts-to-date", timeZone: "Asia/Shanghai", timestampUnit: "auto", showMillis: false },
      input: "1700000000000\n1700000001000"
    },
    placeholders: PLACEHOLDERS["url-encode"],
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#encodeMode"),
        urlScope: $("#urlScope"),
        base64UrlSafe: $("#base64UrlSafe"),
        timeZone: $("#timeZone"),
        timestampUnit: $("#timestampUnit"),
        showMillis: $("#showMillis"),
        outputUnit: $("#outputUnit"),
        groups: Array.from(container.querySelectorAll(".field-group"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = state.mode;
      els.urlScope.value = state.urlScope === "uri" ? "uri" : "component";
      els.base64UrlSafe.checked = state.base64UrlSafe === true;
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
        const placeholder = PLACEHOLDERS[mode] || PLACEHOLDERS["url-encode"];
        shell.setPlaceholders(placeholder.input, placeholder.output);
      }

      function readState() {
        return {
          mode: els.mode.value,
          urlScope: els.urlScope.value,
          base64UrlSafe: els.base64UrlSafe.checked,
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

      for (const el of [
        els.mode,
        els.urlScope,
        els.base64UrlSafe,
        els.timeZone,
        els.timestampUnit,
        els.outputUnit,
        els.showMillis
      ]) {
        el.addEventListener("change", onOptionChange);
      }
      syncModeDependents();

      function mapError(result) {
        if (result.error === "INVALID_URL_ENCODING") {
          return "不是合法的 URL 编码字符串";
        }
        if (result.error === "INVALID_BASE64") {
          return "不是合法的 Base64 字符串";
        }
        if (result.error === "INVALID_TEXT") {
          return `编码失败：${result.message || "包含无法编码的字符"}`;
        }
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
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.encodeTime(input, readState());
          if (!result.ok) {
            return { output: "", hint: mapError(result) };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
